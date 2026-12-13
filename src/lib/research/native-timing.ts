type TokenEvent = { id: number; at_us: number; eos: boolean };

export type NativeTrace = {
  version: 1;
  clock: 'steady_clock';
  prefill_start_us: number | null;
  prefill_end_us: number | null;
  completed: boolean;
  truncated: boolean;
  tokens: TokenEvent[];
};

export type NativeTimingStatus = 'unavailable' | 'missing_or_invalid' | 'captured';

type TraceHost = {
  setWingmanResearchTrace?: (enabled: boolean) => void;
  getWingmanResearchTrace?: () => unknown;
};

const isUnsigned = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** Read only the pinned native protocol. Never fall back to JS or SDK counters. */
export function parseNativeTrace(raw: unknown): NativeTrace | null {
  if (typeof raw !== 'string' || !raw.length || raw.length > 1024 * 1024) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!value || typeof value !== 'object') return null;
  const { version, clock, prefill_start_us, prefill_end_us, completed, truncated, tokens } =
    value as Partial<NativeTrace>;
  if (
    version !== 1 || clock !== 'steady_clock' || typeof completed !== 'boolean' || typeof truncated !== 'boolean' ||
    (prefill_start_us !== null && !isUnsigned(prefill_start_us)) ||
    (prefill_end_us !== null && !isUnsigned(prefill_end_us)) ||
    (prefill_end_us !== null && (prefill_start_us === null || prefill_end_us < prefill_start_us)) ||
    (completed && (prefill_start_us === null || prefill_end_us === null)) ||
    !Array.isArray(tokens)
  ) return null;

  let previous = prefill_end_us;
  const events: TokenEvent[] = [];
  for (const token of tokens) {
    if (
      !token || !isUnsigned(token.id) || !isUnsigned(token.at_us) || typeof token.eos !== 'boolean' ||
      previous === null || token.at_us < previous
    ) return null;
    events.push({ id: token.id, at_us: token.at_us, eos: token.eos });
    previous = token.at_us;
  }
  return { version, clock, prefill_start_us, prefill_end_us, completed, truncated, tokens: events };
}

export function summarizeNativeTrace(trace: NativeTrace | null, eligible: boolean) {
  const valid = eligible && trace?.completed && !trace.truncated;
  const tokens = valid ? trace.tokens.filter((token) => !token.eos) : [];
  const first = tokens[0];
  const last = tokens[tokens.length - 1];
  return {
    native_trace: trace,
    native_ttft_ms: first ? first.at_us / 1000 : null,
    native_token_count: valid ? tokens.length : null,
    native_decode_ms: first && last && last.at_us > first.at_us ? (last.at_us - first.at_us) / 1000 : null,
    prefill_ms: valid && trace.prefill_start_us !== null && trace.prefill_end_us !== null
      ? (trace.prefill_end_us - trace.prefill_start_us) / 1000
      : null,
  };
}

export function readNativeTiming(finish: (() => NativeTrace | null) | null) {
  const native_trace = finish?.() ?? null;
  const native_timing_status: NativeTimingStatus = native_trace ? 'captured' : finish ? 'missing_or_invalid' : 'unavailable';
  return { native_trace, native_timing_status };
}

/** Native methods are present only in builds compiled with the pinned SDK patch. */
export function startNativeTiming(model: unknown): (() => NativeTrace | null) | null {
  if (process.env.EXPO_PUBLIC_WINGMAN_RESEARCH !== '1') return null;
  try {
    const host = (model as { controller?: { nativeModule?: TraceHost } } | null)?.controller?.nativeModule;
    if (typeof host?.setWingmanResearchTrace !== 'function' || typeof host.getWingmanResearchTrace !== 'function') {
      return null;
    }
    host.setWingmanResearchTrace(true);
    let active = true;
    return () => {
      if (!active) return null;
      active = false;
      try {
        return parseNativeTrace(host.getWingmanResearchTrace?.());
      } catch {
        return null;
      } finally {
        // Clear this run before the same loaded model can service another one.
        try { host.setWingmanResearchTrace?.(false); } catch { /* model unloaded */ }
      }
    };
  } catch {
    return null;
  }
}
