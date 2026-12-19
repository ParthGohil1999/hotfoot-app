import { getInferenceEngine } from '@/lib/inference';
import { collectHttpSources, resolveEtConfig, STARTER_MODELS } from '@/lib/models/et-catalog';
import { localPathForSource } from '@/lib/models/et-fetch';
import { readNativeTiming, startNativeTiming, summarizeNativeTrace } from './native-timing';
import { FIXTURES, exactAnswer, firstChunkClock, type Probe, type RunCondition, type RuntimeObservation } from './trials';

type Input = { uri?: string; pcm?: Float32Array; answer?: string; prompt?: string };
type Prepared = { infer(): Promise<Partial<RuntimeObservation>>; dispose(): void };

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
      async infer() {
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
            content: input.prompt ?? fixture.prompt,
            ...(probe === 'vision' ? { mediaPath: input.uri } : {}),
          }]);
          const elapsed = performance.now() - started;
          // A parameterized diagnostic is scored independently by the host, not by the legacy fixed-answer rubric.
          const answer = input.prompt !== undefined ? input.answer : probe === 'text' ? FIXTURES.text.answer : input.answer;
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
