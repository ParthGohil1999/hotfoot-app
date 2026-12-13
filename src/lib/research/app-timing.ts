import { readNativeTiming, startNativeTiming, type NativeTimingStatus, type NativeTrace } from './native-timing';

type OperatorIds = { device_id: string; build_id: string; session_id: string };
type Path = 'requested' | 'without_image' | 'without_tools';

type Attempt = {
  path: Path;
  outcome: 'returned' | 'error';
  native_trace: NativeTrace | null;
  native_timing_status: NativeTimingStatus;
};

type AppTimingRecord = OperatorIds & {
  schema_version: 1;
  evidence_kind: 'app_engine_trace';
  recorded_at: string;
  model_id: string;
  requested_images: number;
  requested_tools: number;
  attempts: Attempt[];
  stopped_early: boolean;
  stop_reason: 'maxTokens' | 'junk' | null;
};

let pending: OperatorIds | null = null;
let captured: AppTimingRecord | null = null;
let capturing = false;

/** One local, operator-initiated engine capture; never use with personal inputs. */
export function armAppTiming(ids: OperatorIds): boolean {
  if (process.env.EXPO_PUBLIC_WINGMAN_RESEARCH !== '1' || capturing) return false;
  pending = { ...ids };
  captured = null;
  return true;
}

export function cancelAppTiming() {
  pending = null;
}

export function appTimingState() {
  return { armed: pending !== null, capturing, captured };
}

export function beginAppTiming(model: unknown, modelId: string, imageCount: number, toolCount: number) {
  if (process.env.EXPO_PUBLIC_WINGMAN_RESEARCH !== '1' || !pending) return null;
  const ids = pending;
  pending = null;
  capturing = true;
  const attempts: Attempt[] = [];

  return {
    async attempt<T>(path: Path, invoke: () => Promise<T>): Promise<T> {
      const readTiming = startNativeTiming(model);
      let outcome: Attempt['outcome'] = 'error';
      try {
        const result = await invoke();
        outcome = 'returned';
        return result;
      } finally {
        // The raw trace is retained for retries and interrupted engine calls. The
        // experimental endpoint is decided only after parent workload scoring.
        attempts.push({ path, outcome, ...readNativeTiming(readTiming) });
      }
    },
    finish(stoppedEarly: boolean, stopReason: AppTimingRecord['stop_reason']) {
      captured = {
        ...ids, schema_version: 1, evidence_kind: 'app_engine_trace',
        recorded_at: new Date().toISOString(), model_id: modelId,
        requested_images: imageCount, requested_tools: toolCount,
        attempts, stopped_early: stoppedEarly, stop_reason: stopReason,
      };
      capturing = false;
    },
  };
}
