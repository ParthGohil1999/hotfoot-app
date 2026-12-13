import { afterEach, describe, expect, it, vi } from 'vitest';

import { appTimingState, armAppTiming, beginAppTiming } from './app-timing';
import { parseNativeTrace, readNativeTiming, startNativeTiming, summarizeNativeTrace } from './native-timing';

const trace = {
  version: 1, clock: 'steady_clock', prefill_start_us: 100, prefill_end_us: 1000,
  completed: true, truncated: false,
  tokens: [
    { id: 501, at_us: 1000, eos: false },
    { id: 502, at_us: 3000, eos: false },
    { id: 1, at_us: 7000, eos: true },
  ],
};

function fakeModel(raw = JSON.stringify(trace)) {
  const methods = { setWingmanResearchTrace: vi.fn(), getWingmanResearchTrace: vi.fn(() => raw) };
  return { methods, model: { controller: { nativeModule: methods } } };
}

afterEach(() => vi.unstubAllEnvs());

describe('native token measurement', () => {
  it('uses the seed and subsequent native token events but excludes EOS', () => {
    const parsed = parseNativeTrace(JSON.stringify(trace));
    expect(summarizeNativeTrace(parsed, true)).toEqual({
      native_trace: trace, native_ttft_ms: 1, native_token_count: 2, native_decode_ms: 2, prefill_ms: 0.9,
    });
  });

  it('keeps incompleteness as evidence without publishing a rate', () => {
    for (const altered of [{ ...trace, completed: false }, { ...trace, truncated: true }]) {
      const parsed = parseNativeTrace(JSON.stringify(altered));
      expect(summarizeNativeTrace(parsed, true)).toEqual({
        native_trace: altered, native_ttft_ms: null, native_token_count: null, native_decode_ms: null, prefill_ms: null,
      });
    }
    expect(summarizeNativeTrace(parseNativeTrace(JSON.stringify(trace)), false).native_decode_ms).toBeNull();
    const one = parseNativeTrace(JSON.stringify({ ...trace, tokens: [trace.tokens[0]] }));
    expect(summarizeNativeTrace(one, true)).toMatchObject({ native_token_count: 1, native_decode_ms: null });
  });

  it('rejects invalid time domains, reversed times, and malformed markers', () => {
    for (const altered of [
      { ...trace, clock: 'wall_clock' },
      { ...trace, prefill_end_us: 90 },
      { ...trace, prefill_start_us: null },
      { ...trace, tokens: trace.tokens.slice().reverse() },
      { ...trace, tokens: [{ id: -1, at_us: 1000, eos: true }] },
    ]) expect(parseNativeTrace(JSON.stringify(altered))).toBeNull();
    expect(parseNativeTrace('{')).toBeNull();
    expect(parseNativeTrace(null)).toBeNull();
  });

  it('only reads an explicitly enabled native hook and clears the capture once', () => {
    const { model, methods } = fakeModel();
    vi.stubEnv('EXPO_PUBLIC_WINGMAN_RESEARCH', '0');
    expect(startNativeTiming(model)).toBeNull();
    expect(methods.setWingmanResearchTrace).not.toHaveBeenCalled();
    vi.stubEnv('EXPO_PUBLIC_WINGMAN_RESEARCH', '1');
    expect(startNativeTiming({})).toBeNull();
    const finish = startNativeTiming(model);
    expect(finish?.()).toEqual(trace);
    expect(finish?.()).toBeNull();
    expect(methods.getWingmanResearchTrace).toHaveBeenCalledTimes(1);
    expect(methods.setWingmanResearchTrace.mock.calls).toEqual([[true], [false]]);
  });

  it('distinguishes an unavailable hook from an invalid capture', () => {
    vi.stubEnv('EXPO_PUBLIC_WINGMAN_RESEARCH', '1');
    expect(readNativeTiming(startNativeTiming({}))).toEqual({
      native_timing_status: 'unavailable', native_trace: null,
    });
    expect(readNativeTiming(startNativeTiming(fakeModel('invalid').model))).toEqual({
      native_timing_status: 'missing_or_invalid', native_trace: null,
    });
    expect(readNativeTiming(startNativeTiming(fakeModel().model))).toEqual({
      native_timing_status: 'captured', native_trace: trace,
    });
  });
});

it('arms one full-app engine operation and separates retries without logging the output', async () => {
  vi.stubEnv('EXPO_PUBLIC_WINGMAN_RESEARCH', '1');
  const { model } = fakeModel();
  const ids = { device_id: 'p01', build_id: 'test', session_id: 's1' };
  expect(beginAppTiming(model, 'llm', 1, 0)).toBeNull();
  expect(armAppTiming(ids)).toBe(true);
  const operation = beginAppTiming(model, 'llm', 1, 0)!;
  expect(beginAppTiming(model, 'llm', 0, 0)).toBeNull();
  const privateText = 'the captured record must never include this text';
  await expect(operation.attempt('requested', async () => { throw new Error(privateText); })).rejects.toThrow(privateText);
  await expect(operation.attempt('without_image', async () => privateText)).resolves.toBe(privateText);
  operation.finish(false, null);
  const { captured, armed, capturing } = appTimingState();
  expect(armed || capturing).toBe(false);
  expect(captured).toMatchObject({
    ...ids, model_id: 'llm', evidence_kind: 'app_engine_trace', requested_images: 1,
    attempts: [
      { path: 'requested', outcome: 'error', native_trace: trace, native_timing_status: 'captured' },
      { path: 'without_image', outcome: 'returned', native_trace: trace, native_timing_status: 'captured' },
    ],
  });
  expect(JSON.stringify(captured)).not.toContain(privateText);
});
