import { getInferenceEngine } from '@/lib/inference';
import { collectHttpSources, resolveEtConfig, STARTER_MODELS } from '@/lib/models/et-catalog';
import { localPathForSource } from '@/lib/models/et-fetch';
import { readNativeTiming, startNativeTiming, summarizeNativeTrace } from './native-timing';
import { FIXTURES, exactAnswer, firstChunkClock, type Probe, type RunCondition, type RuntimeObservation } from './trials';

type Input = { uri?: string; pcm?: Float32Array; answer?: string; prompt?: string };
type Prepared = { infer(inputOverride?: Input): Promise<Partial<RuntimeObservation>>; dispose(): void };

function localSources(config: unknown, sizes: Record<string, number>): unknown {
  if (typeof config === 'string' && /^https?:\/\//i.test(config)) {
    const file = localPathForSource(config);
    if (!file.exists || !file.size) throw new Error('A model asset is missing. Provision it before benchmarking.');
    sizes[config] = file.size;
    return file.uri;
  }
  if (Array.isArray(config)) return config.map((value) => localSources(value, sizes));
  if (config && typeof config === 'object') {
    return Object.fromEntries(
      Object.entries(config).map(([key, value]) => [key, localSources(value, sizes)]),
    );
  }
  return config;
}

function tokenCount(method: () => number): number | null {
  try {
    const count = method();
    return Number.isSafeInteger(count) && count >= 0 ? count : null;
  } catch {
    return null;
  }
}

async function prepare(
  probe: Probe, cfg: never, vad: never, input: Input,
): Promise<Prepared> {
  const et = require('react-native-executorch') as typeof import('react-native-executorch');
  const fixture = FIXTURES[probe];
  if (probe === 'text' || probe === 'vision') {
    const model = await et.LLMModule.fromModelName(cfg, () => {}, () => {});
    try {
      const preset = (cfg as { generationConfig?: { temperature?: number; topP?: number; topp?: number; minP?: number; repetitionPenalty?: number } }).generationConfig;
      model.configure({
        generationConfig: {
          temperature: preset?.temperature ?? 0.6,
          topP: preset?.topP ?? preset?.topp ?? 0.9,
          minP: preset?.minP,
          repetitionPenalty: preset?.repetitionPenalty ?? 1.18,
          outputTokenBatchSize: 8,
          batchTimeInterval: 80,
        },
        chatConfig: {
          ...et.DEFAULT_CHAT_CONFIG,
          contextStrategy: new et.SlidingWindowContextStrategy(et.DEFAULT_CONTEXT_BUFFER_TOKENS),
        },
      });
    } catch (error) {
      model.delete();
      throw error;
    }
    return {
      dispose: () => model.delete(),
      async infer(inputOverride?: Input) {
        const trialInput = inputOverride ?? input;
        let timedOut = false;
        const started = performance.now();
        const clock = firstChunkClock(started, () => performance.now());
        model.setTokenCallback({ tokenCallback: (chunk) => clock.accept(chunk) });
        const stopTiming = startNativeTiming(model);
        const traceFields = (eligible: boolean) => {
          const capture = readNativeTiming(stopTiming);
          return { ...capture, ...summarizeNativeTrace(capture.native_trace, eligible) };
        };
        const timer = setTimeout(() => {
          timedOut = true;
          try { model.interrupt(); } catch { /* shutdown may already have cleared the model */ }
        }, 30000);
        try {
          const output = await model.generate([{
            role: 'user',
            content: trialInput.prompt ?? fixture.prompt,
            ...(probe === 'vision' ? { mediaPath: trialInput.uri } : {}),
          }]);
          const elapsed = performance.now() - started;
          // A parameterized diagnostic is scored independently by the host, not by the legacy fixed-answer rubric.
          const answer = trialInput.prompt !== undefined ? trialInput.answer : probe === 'text' ? FIXTURES.text.answer : trialInput.answer;
          const quality = !timedOut && answer ? exactAnswer(output, answer) : null;
          return {
            outcome: timedOut ? 'timeout' : !output.trim() ? 'error' : quality === false ? 'wrong' : 'ok',
            quality_pass: quality,
            latency_ms: elapsed,
            js_first_chunk_ms: clock.elapsed,
            ...traceFields(!timedOut && !!output.trim()),
            sdk_reported_generated_tokens: tokenCount(() => model.getGeneratedTokenCount()),
            sdk_reported_prompt_tokens: tokenCount(() => model.getPromptTokensCount()),
            output_text: output,
          };
        } catch {
          const elapsed = performance.now() - started;
          return {
            outcome: timedOut ? 'timeout' : 'error', failure_stage: 'inference',
            latency_ms: elapsed, js_first_chunk_ms: clock.elapsed,
            ...traceFields(false),
          };
        } finally {
          clearTimeout(timer);
          stopTiming?.();
        }
      },
    };
  }
  if (probe === 'stt') {
    const model = await et.SpeechToTextModule.fromModelName(cfg, vad);
    const pcm = input.pcm!;
    return {
      dispose: () => model.delete(),
      async infer() {
        const started = performance.now();
        const result = await model.transcribe(pcm);
        const output = typeof result === 'string' ? result : result.text;
        return {
          latency_ms: performance.now() - started,
          outcome: output.trim() ? 'ok' : 'error',
          audio_seconds: pcm.length / 16000,
          output_text: output,
        };
      },
    };
  }
  if (probe === 'tts') {
    const model = await et.TextToSpeechModule.fromModelName(cfg);
    return {
      dispose: () => model.delete(),
      async infer() {
        const started = performance.now();
        const samples = await model.forward(fixture.prompt);
        const elapsed = performance.now() - started;
        const valid = samples.length > 0 && samples.every(Number.isFinite);
        return { latency_ms: elapsed, audio_seconds: samples.length / 24000, outcome: valid ? 'ok' : 'error' };
      },
    };
  }
  const model = await et.TextEmbeddingsModule.fromModelName(cfg);
  return {
    dispose: () => model.delete(),
    async infer() {
      const started = performance.now();
      const vector = await model.forward(fixture.prompt);
      const elapsed = performance.now() - started;
      return {
        latency_ms: elapsed, output_dimension: vector.length,
        outcome: vector.length === 384 && vector.every(Number.isFinite) ? 'ok' : 'error',
      };
    },
  };
}

export async function runRuntimeProbes(
  probe: Probe,
  input: Input,
  repetitions: number,
  condition: RunCondition,
  onRow: (row: RuntimeObservation, resources: Record<string, number>) => void,
): Promise<void> {
  const resources: Record<string, number> = {};
  const blank: RuntimeObservation = {
    outcome: 'ok', quality_pass: null, latency_ms: null, model_load_ms: null,
    js_first_chunk_ms: null, native_ttft_ms: null, native_token_count: null, native_decode_ms: null,
  };
  let phase: 'preflight' | 'load' = 'preflight';
  let model: Prepared;
  let loadMs: number;
  try {
    const et = require('react-native-executorch') as typeof import('react-native-executorch');
    const card = STARTER_MODELS.find((m) => m.slug === FIXTURES[probe].model);
    const original = card ? resolveEtConfig(card) : null;
    if (!original || !collectHttpSources(original).length) throw new Error('Cannot resolve pinned model assets.');
    if (probe === 'vision' && !input.uri) throw new Error('Image fixture required.');
    if (probe === 'stt' && !input.pcm?.length) throw new Error('PCM fixture required.');
    const cfg = localSources(original, resources) as never;
    const vad = (probe === 'stt' ? localSources(et.models.vad.fsmn_vad(), resources) : undefined) as never;
    phase = 'load';
    await getInferenceEngine().destroy();
    const started = performance.now();
    model = await prepare(probe, cfg, vad, input);
    loadMs = performance.now() - started;
  } catch {
    onRow({ ...blank, outcome: phase === 'preflight' ? 'blocked' : 'error', failure_stage: phase }, resources);
    return;
  }
  try {
    if (condition === 'warm') {
      try {
        const priming = await model.infer();
        if (priming.outcome === 'error' || priming.outcome === 'timeout') {
          onRow({ ...blank, ...priming, model_load_ms: loadMs, failure_stage: 'inference' }, resources);
          return;
        }
      } catch {
        onRow({ ...blank, outcome: 'error', model_load_ms: loadMs, failure_stage: 'inference' }, resources);
        return;
      }
    }
    for (let i = 0; i < repetitions; i++) {
      const started = performance.now();
      const base = { ...blank, model_load_ms: i === 0 ? loadMs : null };
      let row: RuntimeObservation;
      try {
        row = { ...base, ...await model.infer() };
      } catch {
        row = { ...base, outcome: 'error', latency_ms: performance.now() - started, failure_stage: 'inference' };
      }
      onRow(row, resources);
      if (row.outcome === 'timeout' || row.outcome === 'error') break;
    }
  } finally {
    model.dispose();
  }
}

// Expanded benchmark: one loaded model per modality. The SDK receives an
// explicit single user message for every generation. No previous conversation
// is passed in. Internal KV-cache reset is not independently verified.
export type BatchRuntimeInput = { id: string; prompt: string; uri?: string };
export type BatchRuntimeEvent = {
  fixture_id: string;
  observation: RuntimeObservation;
  asset_bytes_by_source: Record<string, number>;
  execution_status: 'attempted' | 'not_attempted';
  reason: string | null;
  priming: Partial<RuntimeObservation> | null;
  priming_prompt: string | null;
  start_utc: string;
  end_utc: string;
};

export async function runWarmRuntimeBatch(
  probe: 'text' | 'vision',
  items: readonly BatchRuntimeInput[],
  onRow: (event: BatchRuntimeEvent) => Promise<void>,
  onBefore?: (id: string) => Promise<void>,
): Promise<void> {
  if (!items.length) return;
  const resources: Record<string, number> = {};
  const blank: RuntimeObservation = {
    outcome: 'ok', quality_pass: null, latency_ms: null, model_load_ms: null,
    js_first_chunk_ms: null, native_ttft_ms: null, native_token_count: null, native_decode_ms: null,
  };
  const primePrompt = 'Reply with OK only.';
  let model: Prepared | undefined;
  let loadMs: number | null = null;
  let priming: Partial<RuntimeObservation> | null = null;
  let blockedReason: string | null = null;
  let phase: 'preflight' | 'load' | 'inference' = 'preflight';
  try {
    try {
      const card = STARTER_MODELS.find(m => m.slug === FIXTURES[probe].model);
      const original = card ? resolveEtConfig(card) : null;
      if (!original || !collectHttpSources(original).length) throw new Error('Cannot resolve model assets.');
      if (items.some(item => !item.id || !item.prompt || (probe === 'vision' && !item.uri))) {
        throw new Error('Incomplete fixture input.');
      }
      const cfg = localSources(original, resources) as never;
      phase = 'load';
      await getInferenceEngine().destroy();
      const started = performance.now();
      model = await prepare(probe, cfg, undefined as never, items[0]);
      loadMs = performance.now() - started;
      phase = 'inference';
      // Neutral warm-up prompt; vision reuses the first image only for priming.
      // Priming never contributes a scored task.
      priming = await model.infer({ prompt: primePrompt, uri: items[0].uri });
      if (priming.outcome !== 'ok') blockedReason = 'neutral_priming_failed_' + String(priming.outcome);
    } catch (error) {
      blockedReason = phase + '_failed: ' + String(error).slice(0, 512);
    }
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      await onBefore?.(item.id);
      const startUtc = new Date().toISOString();
      let observation: RuntimeObservation;
      let attempted: 'attempted' | 'not_attempted';
      let rowReason: string | null = blockedReason;
      if (blockedReason || !model) {
        attempted = 'not_attempted';
        observation = { ...blank, outcome: 'blocked', failure_stage: phase, model_load_ms: i === 0 ? loadMs : null };
      } else {
        attempted = 'attempted';
        const started = performance.now();
        try {
          observation = { ...blank, model_load_ms: i === 0 ? loadMs : null, ...await model.infer(item) };
        } catch (error) {
          observation = { ...blank, model_load_ms: i === 0 ? loadMs : null,
            outcome: 'error', failure_stage: 'inference', latency_ms: performance.now() - started };
          rowReason = String(error).slice(0, 512);
        }
        if (observation.outcome === 'error' || observation.outcome === 'timeout') {
          // Do not assume the shared model is still healthy after failed generation.
          blockedReason = 'batch_aborted_after_' + observation.outcome;
        }
      }
      await onRow({ fixture_id: item.id, observation, asset_bytes_by_source: { ...resources },
        execution_status: attempted, reason: rowReason,
        priming: i === 0 ? priming : null, priming_prompt: i === 0 && priming ? primePrompt : null,
        start_utc: startUtc, end_utc: new Date().toISOString() });
    }
  } finally {
    model?.dispose();
  }
}
