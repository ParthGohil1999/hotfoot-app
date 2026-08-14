import { NativeEventEmitter, NativeModules, Platform } from 'react-native';

import { localCompleteOptions } from './local-options';
import { noopEngine } from './noop-engine';
import type {
  CompleteResult,
  InferenceEngine,
  ModelKind,
  SpeakResult,
  ToolDefinition,
  TranscribeResult,
} from './types';

type CactusNative = {
  init: (modelPath: string, corpusDir: string | null, cacheIndex: boolean) => Promise<string>;
  destroy: (handle: string) => Promise<void>;
  complete: (
    handle: string,
    messagesJson: string,
    optionsJson: string | null,
    toolsJson: string | null,
    pcmDataBase64: string | null,
    streamTokens: boolean,
  ) => Promise<string>;
  transcribe: (
    handle: string,
    audioPath: string | null,
    prompt: string | null,
    optionsJson: string | null,
    pcmDataBase64: string | null,
  ) => Promise<string>;
  streamTranscribeStart: (handle: string, optionsJson: string | null) => Promise<string>;
  streamTranscribeProcess: (streamHandle: string, pcmDataBase64: string | null) => Promise<string>;
  streamTranscribeStop: (streamHandle: string) => Promise<string>;
  embed: (handle: string, text: string, normalize: boolean) => Promise<number[]>;
  imageEmbed: (handle: string, imagePath: string) => Promise<number[]>;
  ragQuery: (handle: string, query: string, topK: number) => Promise<string>;
  speak?: (handle: string, text: string, optionsJson: string | null) => Promise<string>;
};

function parseJson<T>(raw: string, fallback: T): T {
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function toolsJson(tools?: ToolDefinition[]) {
  if (!tools?.length) return null;
  return JSON.stringify(tools);
}

export function createCactusEngine(): InferenceEngine {
  if (Platform.OS === 'web') {
    return noopEngine;
  }

  const native = NativeModules.Cactus as CactusNative | undefined;
  if (!native) {
    return noopEngine;
  }

  const handles: Partial<Record<ModelKind, string>> = {};
  let streamHandle: string | null = null;
  const emitter = new NativeEventEmitter(NativeModules.Cactus);

  return {
    isNativeAvailable: true,
    async init(kind, modelPath) {
      const existing = handles[kind];
      if (existing) {
        await native.destroy(existing);
      }
      handles[kind] = await native.init(modelPath, null, false);
    },
    async destroy(kind) {
      const kinds = kind ? [kind] : (Object.keys(handles) as ModelKind[]);
      for (const k of kinds) {
        const h = handles[k];
        if (h) {
          await native.destroy(h);
          delete handles[k];
        }
      }
    },
    async complete({ messages, options, tools, onToken, imagePaths }) {
      const handle = handles.llm ?? handles.vlm;
      if (!handle) {
        return { success: false, response: '', error: 'No LLM/VLM model loaded. Download one in Models.' };
      }
      const payload = messages.map((m) => ({
        role: m.role,
        content: m.content,
        ...(imagePaths?.length && m.role === 'user' ? { images: imagePaths } : {}),
        ...(m.images?.length ? { images: m.images } : {}),
      }));
      let sub: { remove: () => void } | undefined;
      if (onToken) {
        sub = emitter.addListener('onToken', (event: { token?: string }) => {
          if (event.token) onToken(event.token);
        });
      }
      try {
        const raw = await native.complete(
          handle,
          JSON.stringify(payload),
          localCompleteOptions(options),
          toolsJson(tools),
          null,
          Boolean(onToken),
        );
        const parsed = parseJson<CompleteResult>(raw, {
          success: true,
          response: raw,
        });
        if (parsed.cloudHandoff && !options?.cloudHandoff) {
          parsed.cloudHandoff = false;
        }
        return parsed;
      } finally {
        sub?.remove();
      }
    },
    async transcribe({ pcmBase64, audioPath }) {
      const handle = handles.stt;
      if (!handle) {
        return { success: false, response: '', error: 'No STT model loaded.' };
      }
      const raw = await native.transcribe(handle, audioPath ?? null, null, null, pcmBase64 ?? null);
      return parseJson<TranscribeResult>(raw, { success: true, response: raw });
    },
    async streamTranscribeStart() {
      const handle = handles.stt;
      if (!handle) throw new Error('No STT model loaded.');
      streamHandle = await native.streamTranscribeStart(handle, '{"language":"en"}');
    },
    async streamTranscribeProcess(pcmBase64) {
      if (!streamHandle) return { confirmed: '', pending: '' };
      const raw = await native.streamTranscribeProcess(streamHandle, pcmBase64);
      return parseJson(raw, { confirmed: '', pending: '' });
    },
    async streamTranscribeStop() {
      if (!streamHandle) return { confirmed: '' };
      const raw = await native.streamTranscribeStop(streamHandle);
      streamHandle = null;
      return parseJson(raw, { confirmed: '' });
    },
    async speak(text) {
      const handle = handles.tts;
      if (!handle) {
        return {
          success: false,
          pcmBase64: '',
          sampleRate: 24000,
          error: 'No Cactus TTS model loaded. Download a TTS bundle in Models.',
        };
      }
      try {
        const raw = native.speak
          ? await native.speak(handle, text, null)
          : JSON.stringify({
              success: false,
              error: 'Cactus TTS native method missing. OS TTS is disabled.',
            });
        return parseJson<SpeakResult>(raw, { success: true, pcmBase64: raw, sampleRate: 24000 });
      } catch (e) {
        return {
          success: false,
          pcmBase64: '',
          sampleRate: 24000,
          error: e instanceof Error ? e.message : String(e),
        };
      }
    },
    async embed(text) {
      const handle = handles.embed ?? handles.llm;
      if (!handle) return [];
      return native.embed(handle, text, true);
    },
    async imageEmbed(imagePath) {
      const handle = handles.vlm ?? handles.llm;
      if (!handle) return [];
      return native.imageEmbed(handle, imagePath);
    },
    async ragQuery(query, topK = 5) {
      const handle = handles.llm ?? handles.embed;
      if (!handle) return { chunks: [] };
      const raw = await native.ragQuery(handle, query, topK);
      const parsed = parseJson<{ chunks?: { content: string; score: number; source?: string }[] }>(raw, {});
      return { chunks: parsed.chunks ?? [] };
    },
  };
}
