import io
import json
from pathlib import Path
import subprocess
import sys
import tempfile
import unittest
import xml.etree.ElementTree as ET

if __package__:
    from . import analyze
else:
    import analyze


def trial(run_id="r1", **changes):
    return {
        "schema_version": 1,
        "run_id": run_id,
        "session_id": "session",
        "device_id": "device",
        "build_id": "build",
        "pair_id": None,
        "track": "app",
        "workload": "text",
        "fixture_id": "fixture",
        "model_id": "model",
        "condition": "warm",
        "network": "offline",
        "outcome": "ok",
        "latency_ms": 10,
        "quality_pass": True,
        **changes,
    }


def load(*rows):
    text = "\n".join(json.dumps(row) for row in rows)
    return analyze.load_trials([("trials.ndjson", io.StringIO(text))])


class ValidationTests(unittest.TestCase):
    def test_bad_json_and_invalid_fields_include_source_and_line(self):
        cases = [
            ("{", "Expecting"),
            ("[]", "expected a JSON object"),
            (json.dumps(trial(schema_version=True)), "schema_version"),
            (json.dumps(trial(schema_version=2)), "schema_version"),
            (json.dumps(trial(track="native")), "track"),
            (json.dumps(trial(condition="cold")), "condition"),
            (json.dumps(trial(session_id="")), "session_id"),
            (json.dumps(trial(pair_id=4)), "pair_id"),
            (json.dumps(trial(latency_ms=-1)), "latency_ms"),
            (json.dumps(trial(latency_ms=1e308)).replace("1e+308", "1e309"), "latency_ms"),
            (json.dumps(trial(latency_ms=float("nan"))), "NaN is not valid JSON"),
            (json.dumps(trial(quality_pass=1)), "quality_pass"),
            (json.dumps(trial(egress_bytes=True)), "egress_bytes"),
            (json.dumps(trial(native_token_count=1.5)), "native_token_count"),
            (json.dumps(trial(thermal_state="")), "thermal_state"),
        ]
        missing = trial()
        del missing["pair_id"]
        cases.append((json.dumps(missing), "missing required field pair_id"))
        for line, message in cases:
            with self.subTest(line=line):
                with self.assertRaisesRegex(ValueError, f"source.ndjson:2: .*{message}"):
                    analyze.load_trials([("source.ndjson", io.StringIO("\n" + line))])

    def test_duplicate_run_ids_rejected_across_sources_and_sessions(self):
        with self.assertRaisesRegex(ValueError, r"b.ndjson:1: duplicate run_id 'r1' .*a.ndjson:2"):
            analyze.load_trials([
                ("a.ndjson", io.StringIO("\n" + json.dumps(trial()))),
                ("b.ndjson", io.StringIO(json.dumps(trial(session_id="another")))),
            ])

    def test_extensions_are_ignored_and_absent_quality_is_inconclusive(self):
        raw = trial(latency_ms=None, temp_c=-2, extension={"unused": [1, "x"]})
        del raw["quality_pass"]
        row, = load(raw)
        self.assertNotIn("extension", row)
        self.assertIsNone(row["latency_ms"])
        self.assertIsNone(row["quality_pass"])
        self.assertEqual(row["temp_c"], -2)

    def test_trace_fields_are_recomputed_and_inconsistent_values_are_rejected(self):
        trace = {
            "version": 1, "clock": "steady_clock", "prefill_start_us": 100, "prefill_end_us": 900,
            "completed": True, "truncated": False,
            "tokens": [{"id": i, "at_us": t, "eos": eos}
                       for i, t, eos in ((1, 900, False), (2, 1000, False), (3, 2500, True))],
        }
        measured, failure, partial = load(
            trial("confirmed", native_trace=trace, native_token_count=2),
            trial("interrupted", native_trace=trace, outcome="timeout"),
            trial("partial", native_trace={**trace, "truncated": True}),
        )
        self.assertEqual((measured["prefill_ms"], measured["native_ttft_ms"], measured["native_decode_ms"]), (0.8, 0.9, 0.1))
        self.assertIsNone(failure["native_token_count"])
        self.assertIsNone(partial["native_ttft_ms"])
        with self.assertRaisesRegex(ValueError, "native_token_count conflicts"):
            load(trial(native_trace=trace, native_token_count=3))
        with self.assertRaisesRegex(ValueError, "out of order"):
            load(trial(native_trace={**trace, "tokens": list(reversed(trace["tokens"]))}))


class SummaryTests(unittest.TestCase):
    def test_keep_failures_and_separate_quality_from_completion(self):
        rows = load(
            trial("qualified", latency_ms=10),
            trial("measured", latency_ms=20, quality_pass=None),
            trial("unqualified", latency_ms=30, quality_pass=False),
            trial("untimed", latency_ms=None, quality_pass=True),
            *(trial(outcome, outcome=outcome, latency_ms=999) for outcome in analyze.ENUMS["outcome"] if outcome != "ok"),
        )
        group, = analyze.summarize(rows)["groups"]
        self.assertEqual(group["attempts"], 9)
        self.assertEqual(group["outcomes"], {"ok": 4, "wrong": 1, "timeout": 1, "error": 1, "fallback": 1, "blocked": 1})
        self.assertEqual(group["qualified_successes"], 2)
        self.assertEqual(group["qualified_completion"], {
            "rate": 2 / 9, "sessions": 1, "session_clustered_ci": None,
        })
        self.assertEqual(group["ok_quality_inconclusive"], 1)
        self.assertEqual(group["ok_quality_failed"], 1)
        self.assertEqual(group["latency_ms"], {"n": 3, "median": 20, "q1": 15, "q3": 25, "iqr": 10})
        self.assertEqual(group["qualified_latency_ms"]["n"], 1)
        self.assertEqual(group["qualified_latency_ms"]["median"], 10)

    def test_egress_zero_and_missing_and_other_optional_metrics(self):
        group, = analyze.summarize(load(
            trial("zero", egress_attempts=0, egress_bytes=0, gross_energy_j=2, idle_energy_j=3,
                  peak_memory_bytes=100, idle_memory_bytes=50, thermal_state="nominal"),
            trial("missing", egress_attempts=None, native_ttft_ms=0, gross_energy_j=4),
            trial("positive", outcome="timeout", egress_attempts=1, egress_bytes=123,
                  thermal_state="serious", js_first_chunk_ms=1, temp_c=39),
        ))["groups"]
        for field in ("egress_attempts", "egress_bytes"):
            with self.subTest(field=field):
                self.assertEqual(group[field]["n"], 2)
                self.assertEqual(group[field]["missing"], 1)
                self.assertEqual(group[field]["observed_zero"], 1)
                self.assertEqual(group[field]["observed_nonzero"], 1)
        self.assertEqual(group["thermal_state"], {"observed": {"nominal": 1, "serious": 1}, "missing": 1})
        optional = group["optional_metrics"]
        self.assertEqual(optional["net_energy_j"]["median"], -1)
        self.assertEqual(optional["gross_energy_j"]["n"], 2)
        self.assertEqual(optional["native_ttft_ms"]["median"], 0)
        self.assertEqual(optional["native_decode_ms"]["n"], 0)
        self.assertIsNone(optional["native_decode_ms"]["median"])
        self.assertEqual(optional["js_first_chunk_ms"]["median"], 1)
        self.assertEqual(optional["peak_memory_bytes"]["median"], 100)
        self.assertEqual(optional["relative_peak_memory_bytes"]["median"], 50)

    def test_decode_rate_does_not_use_sdk_counters_or_untimed_runs(self):
        group, = analyze.summarize(load(
            trial("traced", native_token_count=11, native_decode_ms=2000),
            trial("sdk-only", sdk_reported_generated_tokens=12, native_decode_ms=2000),
            trial("one", native_token_count=1, native_decode_ms=2000),
            trial("zero-time", native_token_count=11, native_decode_ms=0),
            trial("timed-failed", native_token_count=11, native_decode_ms=1, outcome="timeout"),
        ))["groups"]
        rate = group["optional_metrics"]["native_decode_tps"]
        self.assertEqual(rate["n"], 1)
        self.assertEqual(rate["median"], 5)

    def test_intervals_resample_whole_sessions_and_require_variation(self):
        rows = load(
            *(trial(f"app-a-{i}", session_id="a", pair_id=str(i), latency_ms=20) for i in range(10)),
            *(trial(f"rt-a-{i}", session_id="a", pair_id=str(i), track="runtime") for i in range(10)),
            trial("app-b", session_id="b", pair_id="0", latency_ms=30),
            trial("rt-b", session_id="b", pair_id="0", track="runtime"),
            trial("app-b-failed", session_id="b", quality_pass=False),
        )
        self.assertIsNone(analyze.summarize(rows)["paired"][0]["median_session_clustered_ci_ms"])
        insufficient = analyze.summarize(rows, bootstrap=(1000, 3, 0))
        self.assertIsNone(insufficient["paired"][0]["median_session_clustered_ci_ms"])
        summary = analyze.summarize(rows, bootstrap=(1000, 2, 0))
        self.assertEqual(summary, analyze.summarize(list(reversed(rows)), bootstrap=(1000, 2, 0)))
        app, runtime = summary["groups"]
        ci = app["qualified_completion"]["session_clustered_ci"]
        self.assertEqual((ci["lower"], ci["upper"], ci["sessions"]), (0.5, 1, 2))
        self.assertIsNone(runtime["qualified_completion"]["session_clustered_ci"])
        pair, = summary["paired"]
        ci = pair["median_session_clustered_ci_ms"]
        self.assertEqual((ci["lower"], ci["upper"], ci["sessions"]), (10, 20, 2))

    def test_tails_require_reported_sample_minimums(self):
        minimums = analyze.summarize([])["definitions"]["tail_minimum_n"]
        for field, minimum in minimums.items():
            with self.subTest(field=field):
                self.assertNotIn(field, analyze.distribution(range(minimum - 1)))
                self.assertIn(field, analyze.distribution(range(minimum)))
        self.assertAlmostEqual(analyze.distribution(range(100))["p95"], 94.05)

    def test_pairing_requires_exact_keys_and_separates_signed_deltas(self):
        rows = []
        for pair, delta in (("slow", 20), ("fast", -10), ("same", 0)):
            rows += [
                trial(f"{pair}-runtime", pair_id=pair, track="runtime", latency_ms=10),
                trial(f"{pair}-app", pair_id=pair, latency_ms=10 + delta),
            ]
        mismatches = {
            "device_id": "other-device", "build_id": "other-build", "model_id": "other-model",
            "workload": "rag", "fixture_id": "other-fixture", "condition": "process_cold", "network": "online",
            "session_id": "second",
        }
        for field, value in mismatches.items():
            rows += [
                trial(f"{field}-runtime", pair_id=field, track="runtime"),
                trial(f"{field}-app", pair_id=field, **{field: value}),
            ]
        rows += [
            trial("pair-id-runtime", pair_id="runtime-only", track="runtime"),
            trial("pair-id-app", pair_id="app-only"),
            trial("no-pair-runtime", track="runtime"),
        ]
        summary = analyze.summarize(load(*rows))
        paired = summary["paired"]
        exact, = [item for item in paired if item["pair_counts"]["usable"]]
        self.assertEqual(exact["pair_counts"], {
            "usable": 3, "unmatched": len(mismatches) + 3, "ambiguous": 0, "unusable": 0,
        })
        self.assertEqual(sum(item["pair_counts"]["unmatched"] for item in paired), 2 * len(mismatches) + 2)
        self.assertEqual((exact["app_slower"], exact["app_faster"], exact["equal"]), (1, 1, 1))
        self.assertEqual(exact["app_minus_runtime_latency_ms"], {"n": 3, "median": 0, "q1": -5, "q3": 10, "iqr": 15})
        self.assertEqual(summary["attempts_without_pair_id"], 1)

    def test_pair_ids_can_be_reused_in_independent_sessions(self):
        rows = []
        for session in ("first", "second"):
            rows.extend([
                trial(f"{session}-app", pair_id="pair", session_id=session, latency_ms=24),
                trial(f"{session}-runtime", pair_id="pair", session_id=session, track="runtime", latency_ms=20),
            ])
        item, = analyze.summarize(load(*rows))["paired"]
        self.assertEqual(item["pair_counts"], {"usable": 2, "unmatched": 0, "ambiguous": 0, "unusable": 0})
        self.assertEqual(item["app_minus_runtime_latency_ms"]["median"], 4)

    def test_nonqualified_untimed_and_ambiguous_pairs_are_excluded(self):
        rows = []
        for i, changes in enumerate((
            {"quality_pass": False}, {"quality_pass": None}, {"outcome": "fallback"}, {"latency_ms": None},
        )):
            rows.extend([trial(f"app-{i}", pair_id=str(i), **changes),
                         trial(f"rt-{i}", pair_id=str(i), track="runtime")])
        rows.extend([trial("app-final", pair_id="ambiguous"),
                     trial("app-repeated", pair_id="ambiguous"),
                     trial("rt-final", pair_id="ambiguous", track="runtime")])
        item, = analyze.summarize(load(*rows))["paired"]
        self.assertEqual(item["pair_counts"], {"usable": 0, "unmatched": 0, "ambiguous": 1, "unusable": 4})
        self.assertEqual(item["paired_qualified_completion"], {"both": 1, "app_only": 0, "runtime_only": 3, "neither": 0})
        self.assertIsNone(item["app_minus_runtime_latency_ms"]["median"])

    def test_group_dimensions_and_deterministic_svg_with_safe_labels(self):
        rows = load(
            trial("zero", device_id="device <&>", latency_ms=0),
            trial("negative-zero", device_id="device <&>", latency_ms=-0.0),
            trial("no-timing", condition="offline_reboot", outcome="blocked", latency_ms=100),
            trial("runtime", track="runtime", latency_ms=7),
        )
        report = analyze.summarize(rows)
        reversed_report = analyze.summarize(rows[::-1])
        self.assertEqual(len(report["groups"]), 3)
        self.assertEqual(json.dumps(report, sort_keys=True), json.dumps(reversed_report, sort_keys=True))
        svg = analyze.latency_svg(report)
        self.assertEqual(svg, analyze.latency_svg(reversed_report))
        root = ET.fromstring(svg)
        labels = [node.text for node in root.findall("{*}text")]
        self.assertTrue(any("device <&>" in label for label in labels))
        self.assertTrue(any("0 ms (n=2)" in label for label in labels))
        self.assertTrue(any("No measured qualified latency (n=0)" in label for label in labels))

    def test_completion_grid_distinguishes_unattempted_cells_and_failures(self):
        rows = load(
            trial("qualified"),
            trial("failed", condition="offline_reboot", outcome="blocked"),
            trial("other-cell", device_id="other"),
            trial("runtime-not-plotted", track="runtime", condition="dropout", network="dropout"),
        )
        svg = analyze.completion_svg(analyze.summarize(rows))
        self.assertEqual(svg, analyze.completion_svg(analyze.summarize(rows[::-1])))
        root = ET.fromstring(svg)
        labels = [node.text for node in root.findall("{*}text")]
        self.assertIn("1/1", labels)
        self.assertIn("0/1", labels)
        self.assertIn("—", labels)
        self.assertNotIn("dropout", labels)
        self.assertIsNone(analyze.completion_svg(analyze.summarize(rows[-1:])))

    def test_paired_figure_uses_the_signed_scale_and_ignores_unusable_pairs(self):
        rows = load(
            trial("faster-app", pair_id="f", fixture_id="fast", latency_ms=1),
            trial("faster-rt", pair_id="f", fixture_id="fast", track="runtime"),
            trial("slower-app", pair_id="s", fixture_id="slow", latency_ms=30),
            trial("slower-rt", pair_id="s", fixture_id="slow", track="runtime"),
            trial("unusable-app", pair_id="u", fixture_id="unusable", quality_pass=None),
            trial("unusable-rt", pair_id="u", fixture_id="unusable", track="runtime"),
        )
        svg = analyze.paired_latency_svg(analyze.summarize(rows))
        self.assertEqual(svg, analyze.paired_latency_svg(analyze.summarize(rows[::-1])))
        root = ET.fromstring(svg)
        texts = [node.text for node in root.findall("{*}text")]
        self.assertFalse(any("unusable" in label for label in texts))
        self.assertIn("-9 ms (n=1, sessions=1)", texts)
        self.assertIn("20 ms (n=1, sessions=1)", texts)
        zero, = [float(node.attrib["x1"]) for node in root.findall("{*}line")
                 if node.attrib["stroke"] == "#8292a8"]
        left, right = [float(node.attrib["cx"]) for node in root.findall("{*}circle")]
        self.assertLess(left, zero)
        self.assertGreater(right, zero)
        self.assertIsNone(analyze.paired_latency_svg(analyze.summarize(rows[-2:])))


class CommandTests(unittest.TestCase):
    def run_cli(self, out, *, text="", inputs=("-",)):
        return subprocess.run(
            [sys.executable, "-B", str(Path(analyze.__file__).resolve()), *inputs, "--out-dir", str(out)],
            input=text, capture_output=True, text=True, check=False,
        )

    def test_cli_writes_reports_and_empty_input_clears_stale_chart(self):
        with tempfile.TemporaryDirectory() as temp:
            out = Path(temp) / "report"
            log = Path(temp) / "valid.ndjson"
            log.write_text("".join(json.dumps(row) + "\n" for row in (
                trial("app", pair_id="matched"), trial("rt", pair_id="matched", track="runtime"),
            )), encoding="utf-8")
            full = self.run_cli(out, inputs=(str(log),))
            self.assertEqual(full.returncode, 0, full.stderr)
            chart = out / "latency.svg"
            completion = out / "completion.svg"
            paired = out / "paired-latency.svg"
            self.assertTrue(chart.is_file())
            self.assertTrue(completion.is_file())
            self.assertTrue(paired.is_file())
            empty = self.run_cli(out, text=" \n\n")
            self.assertEqual(empty.returncode, 0, empty.stderr)
            self.assertIn("No device results", empty.stdout)
            self.assertFalse(chart.exists())
            self.assertFalse(completion.exists())
            self.assertFalse(paired.exists())
            summary = json.loads((out / "summary.json").read_text(encoding="utf-8"))
            self.assertEqual(summary["status"], "no_device_results")
            self.assertEqual((summary["attempts"], summary["groups"], summary["paired"]), (0, [], []))
            self.assertIsNone(analyze.latency_svg(summary))

    def test_cli_fails_invalid_input_without_writing_reports(self):
        with tempfile.TemporaryDirectory() as temp:
            out = Path(temp) / "unused"
            result = self.run_cli(out, text=json.dumps(trial()) + "\nbad\n")
            self.assertEqual(result.returncode, 2)
            self.assertIn("stdin:2:", result.stderr)
            self.assertFalse(out.exists())


if __name__ == "__main__":
    unittest.main()
