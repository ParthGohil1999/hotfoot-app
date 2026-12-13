import type { NativeTimingStatus, NativeTrace } from './native-timing';

export const FIXTURES = {
  text: { id: 'arith-01', model: 'lfm2-5-350m-q', prompt: 'What is 17 plus 26? Reply with the number only.', answer: '43' },
  vision: { id: 'color-01', model: 'lfm2-5-vl-450m-q', prompt: 'What color is the square at the center? Reply with one color word.' },
  stt: { id: 'speech-external', model: 'whisper-tiny-en', prompt: '' },
  tts: { id: 'synth-01', model: 'kokoro-heart', prompt: 'The library opens at nine. Please bring your notebook.' },
  embedding: { id: 'embed-01', model: 'minilm-l6', prompt: 'The greenhouse is warmer than the school garden.' },
} as const;

export type Probe = keyof typeof FIXTURES;
export type NetworkLabel = 'offline' | 'online';
export type RunCondition = 'warm' | 'process_cold';
export type Outcome = 'ok' | 'wrong' | 'timeout' | 'error' | 'fallback' | 'blocked';

export type RuntimeObservation = {
  outcome: Outcome;
  quality_pass: boolean | null;
  latency_ms: number | null;
  model_load_ms: number | null;
  js_first_chunk_ms: number | null;
  native_ttft_ms: number | null;
  native_token_count: number | null;
  native_decode_ms: number | null;
  prefill_ms?: number | null;
  native_trace?: NativeTrace | null;
  native_timing_status?: NativeTimingStatus;
  sdk_reported_generated_tokens?: number | null;
  sdk_reported_prompt_tokens?: number | null;
  failure_stage?: 'preflight' | 'load' | 'inference';
  audio_seconds?: number;
  output_dimension?: number;
  output_text?: string;
};

/** JS only: a callback may deliver several native tokens at once. */
export function firstChunkClock(start: number, now: () => number) {
  let first: number | null = null;
  return {
    accept(chunk: string) {
      if (first === null && chunk.length) first = now() - start;
    },
    get elapsed() {
      return first;
    },
  };
}

export function exactAnswer(text: string, answer: string): boolean {
  const normalize = (s: string) => s.trim().toLowerCase().replace(/[.!?]$/, '').trim();
  return normalize(text) === normalize(answer);
}

/** Accept only the fixed canonical PCM fixture format shared with the phone path. */
export function readPcmFixture(bytes: Uint8Array): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const marker = (offset: number, value: string) =>
    [...value].every((letter, i) => bytes[offset + i] === letter.charCodeAt(0));
  if (
    bytes.length <= 44 || bytes.length > 44 + 30 * 16000 * 2 ||
    (bytes.length - 44) % 2 !== 0 ||
    !marker(0, 'RIFF') || !marker(8, 'WAVE') ||
    !marker(12, 'fmt ') || !marker(36, 'data') ||
    view.getUint32(4, true) !== bytes.length - 8 ||
    view.getUint32(16, true) !== 16 || view.getUint16(20, true) !== 1 ||
    view.getUint16(22, true) !== 1 || view.getUint32(24, true) !== 16000 ||
    view.getUint32(28, true) !== 32000 || view.getUint16(32, true) !== 2 ||
    view.getUint16(34, true) !== 16 || view.getUint32(40, true) !== bytes.length - 44
  ) {
    throw new Error('Use a canonical WAV fixture: mono PCM16, 16 kHz, at most 30 seconds.');
  }
  const out = new Float32Array((bytes.length - 44) / 2);
  for (let i = 0; i < out.length; i++) out[i] = view.getInt16(44 + 2 * i, true) / 32768;
  return out;
}
