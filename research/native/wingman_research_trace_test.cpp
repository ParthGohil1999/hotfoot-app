// From the repo root after applying the dependency patch:
// clang++ -std=c++20 -pthread -Wall -Wextra -Werror \
//   -I node_modules/react-native-executorch/common \
//   -isystem node_modules/react-native-executorch/third-party/include \
//   research/native/wingman_research_trace_test.cpp -o /tmp/wingman-trace-test
// /tmp/wingman-trace-test

#include <cassert>
#include <future>
#include <thread>

#include <nlohmann/json.hpp>
#include <runner/wingman_research_trace.h>

using executorch::extension::llm::WingmanResearchTrace;
using nlohmann::json;

int main() {
  WingmanResearchTrace trace;
  assert(trace.get().empty());
  {
    WingmanResearchTrace::Request disabled(trace);
    assert(!disabled.get());
    disabled.complete();
  }
  assert(trace.get().empty());

  trace.setEnabled(true);
  assert(trace.get().empty());
  {
    WingmanResearchTrace::Request request(trace);
    auto *active = request.get();
    assert(active);
    active->prefillBegin();
    active->prefillReturned(12, false);
    active->sampled(15, false);
    active->sampled(2, true);
    request.complete();
    assert(trace.get().empty());
  }
  auto result = json::parse(trace.get());
  assert(result.size() == 7);
  assert(result.at("version") == 1);
  assert(result.at("clock") == "steady_clock");
  assert(result.at("completed") == true);
  assert(result.at("truncated") == false);
  const auto prefillStart = result.at("prefill_start_us").get<int64_t>();
  const auto prefillEnd = result.at("prefill_end_us").get<int64_t>();
  assert(result.at("prefill_start_us").is_number_integer());
  assert(result.at("prefill_end_us").is_number_integer());
  assert(prefillStart >= 0);
  assert(prefillEnd >= prefillStart);
  const auto tokens = result.at("tokens");
  assert(tokens.size() == 3);
  assert(tokens.at(0) == json({{"id", 12}, {"at_us", prefillEnd}, {"eos", false}}));
  assert(tokens.at(1).at("id") == 15);
  assert(tokens.at(1).at("eos") == false);
  assert(tokens.at(2).at("id") == 2);
  assert(tokens.at(2).at("eos") == true);
  auto prior = prefillEnd;
  for (const auto &token : tokens) {
    assert(token.size() == 3);
    assert(token.at("at_us").is_number_integer());
    const auto at = token.at("at_us").get<int64_t>();
    assert(at >= prior);
    prior = at;
  }

  {
    WingmanResearchTrace::Request earlyFailure(trace);
    assert(trace.get().empty()); // Hide previous request during generation.
  }
  result = json::parse(trace.get());
  assert(result.at("completed") == false);
  assert(result.at("prefill_start_us").is_null());
  assert(result.at("prefill_end_us").is_null());
  assert(result.at("tokens").empty());
  {
    WingmanResearchTrace::Request returnedFailure(trace);
    returnedFailure.get()->prefillBegin();
    returnedFailure.get()->prefillReturned(std::nullopt, false);
  }
  result = json::parse(trace.get());
  assert(result.at("completed") == false);
  assert(result.at("prefill_end_us").is_number_integer());
  assert(result.at("tokens").empty());

  try {
    WingmanResearchTrace::Request thrownFailure(trace);
    thrownFailure.get()->prefillBegin();
    throw 1;
  } catch (int) {
    result = json::parse(trace.get());
    assert(result.at("completed") == false);
    assert(result.at("prefill_start_us").is_number_integer());
    assert(result.at("prefill_end_us").is_null());
    assert(result.at("tokens").empty());
  }

  for (std::size_t extra : {0, 1}) {
    {
      WingmanResearchTrace::Request request(trace);
      request.get()->prefillBegin();
      request.get()->prefillReturned(0, true); // Even a seed can be EOS.
      for (std::size_t i = 1; i < WingmanResearchTrace::kMaxSamples + extra;
           ++i) {
        request.get()->sampled(i, false);
      }
      request.complete();
    }
    result = json::parse(trace.get());
    assert(result.at("completed") == true);
    assert(result.at("truncated") == (extra > 0));
    assert(result.at("tokens").size() == WingmanResearchTrace::kMaxSamples);
    assert(result.at("tokens").front().at("eos") == true);
    assert(result.at("tokens").back().at("id") ==
           WingmanResearchTrace::kMaxSamples - 1);
  }

  WingmanResearchTrace other;
  assert(other.get().empty());
  trace.reset();
  assert(trace.get().empty());
  std::promise<void> started;
  std::promise<void> resumed;
  auto waitForStart = started.get_future();
  auto waitForResume = resumed.get_future();
  std::thread worker([&] {
    WingmanResearchTrace::Request stale(trace);
    stale.get()->prefillBegin();
    started.set_value();
    waitForResume.wait();
    stale.get()->prefillReturned(99, true);
    stale.complete();
  });
  waitForStart.wait();
  assert(trace.get().empty());
  trace.setEnabled(false);
  assert(trace.get().empty());
  trace.setEnabled(true);
  {
    WingmanResearchTrace::Request replacement(trace);
    replacement.get()->prefillBegin();
    replacement.get()->prefillReturned(25, false);
    replacement.complete();
  }
  resumed.set_value();
  worker.join();
  result = json::parse(trace.get());
  assert(result.at("tokens").size() == 1);
  assert(result.at("tokens").front().at("id") == 25);
  assert(other.get().empty());
  trace.setEnabled(false);
  assert(trace.get().empty());
}
