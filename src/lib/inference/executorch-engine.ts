import { Platform } from 'react-native';

import { nativeEtAvailable } from '@/lib/et/bootstrap';
import { audioPathToFloat32, base64ToBytes, float32ToPcm16Base64, pcm16OrWavToFloat32 } from '@/lib/et/audio';
import { STARTER_MODELS, resolveEtConfig } from '@/lib/models/et-catalog';
import { isToolCapable } from '@/lib/models/capabilities';
import { isDegenerateText, isScriptSoup, isTrainingLeak, isWordSalad, LONG_FORM_MAX_WORDS, countWords, polishLongFormReply, sanitizeChatReply, visibleChatReply } from '@/lib/inference/guardrails';
import { logChat } from '@/lib/log';
import { beginAppTiming } from '@/lib/research/app-timing';
import { noopEngine } from './noop-engine';
import type {
  CompleteResult,
  InferenceEngine,
  ModelKind,
  SpeakResult,
  ToolDefinition,
  TranscribeResult,
} from './types';

type Loaded = {
  kind: ModelKind;
  slug: string;
  llm?: import('react-native-executorch').LLMModule;
  stt?: import('react-native-executorch').SpeechToTextModule;
  tts?: import('react-native-executorch').TextToSpeechModule;
  embed?: import('react-native-executorch').TextEmbeddingsModule;
  imageEmbed?: import('react-native-executorch').ImageEmbeddingsModule;
  tokenizer?: import('react-native-executorch').TokenizerModule;
  generation?: {
    temperature?: number;
    topP?: number;
    minP?: number;
    repetitionPenalty?: number;
  };
};

const HEAVY: ModelKind[] = ['llm', 'vlm', 'stt', 'tts', 't2i', 'detect', 'instanceSeg', 'semanticSeg'];

export function createExecutorchEngine(): InferenceEngine {
  if (Platform.OS === 'web' || !nativeEtAvailable()) {
    return noopEngine;
  }

  const loaded = new Map<ModelKind, Loaded>();
  let tokenSink: ((t: string) => void) | undefined;
  let sttLoop: AsyncGenerator | null = null;
  let pending = '';
  let confirmed = '';

  async function unloadKind(kind: ModelKind) {
    const row = loaded.get(kind);
    if (!row) return;
    try {
      row.llm?.interrupt();
    } catch {
      /* ignore */
    }
    try {
      row.llm?.delete();
      row.stt?.delete();
      row.tts?.delete();
      row.embed?.delete();
      row.imageEmbed?.delete();
    } catch {
      /* ignore */
    }
    loaded.delete(kind);
  }

  const engine: InferenceEngine = {
    isNativeAvailable: true,
    lastInitError: null,
    isLoaded(kind) {
      return loaded.has(kind);
    },
    loadedSlug(kind) {
      return loaded.get(kind)?.slug ?? null;
    },
    async init(kind, modelPath) {
      const slug = modelPath;
      const card = STARTER_MODELS.find((c) => c.slug === slug);
      if (!card?.et) throw new Error(`Unknown ExecuTorch model ${slug}`);
      if (HEAVY.includes(kind)) {
        for (const k of [...loaded.keys()]) {
          if (k !== kind && HEAVY.includes(k)) await unloadKind(k);
        }
      }
      if (loaded.get(kind)?.slug === slug) return;
      await unloadKind(kind);

      const et = require('react-native-executorch') as typeof import('react-native-executorch');
      const cfg = resolveEtConfig(card) as never;
      if (!cfg) throw new Error(`Could not resolve ${slug}`);
      logChat('et init', { kind, slug });
      const started = Date.now();
      try {
        if (kind === 'llm' || kind === 'vlm') {
          const llm = await et.LLMModule.fromModelName(
            cfg,
            () => {},
            (token) => tokenSink?.(token),
          );
          const preset = cfg as {
            generationConfig?: {
              temperature?: number;
              topP?: number;
              topp?: number;
              minP?: number;
              repetitionPenalty?: number;
            };
          };
          const generation = {
            temperature: preset.generationConfig?.temperature ?? 0.6,
            topP: preset.generationConfig?.topP ?? preset.generationConfig?.topp ?? 0.9,
            minP: preset.generationConfig?.minP,
            repetitionPenalty: preset.generationConfig?.repetitionPenalty ?? 1.18,
          };
          llm.configure({
            generationConfig: {
              ...generation,
              outputTokenBatchSize: 8,
              batchTimeInterval: 80,
            },
            chatConfig: {
              ...et.DEFAULT_CHAT_CONFIG,
              contextStrategy: new et.SlidingWindowContextStrategy(et.DEFAULT_CONTEXT_BUFFER_TOKENS),
            },
          });
          loaded.set(kind, { kind, slug, llm, generation });
        } else if (kind === 'stt') {
          const vadCfg = et.models.vad.fsmn_vad();
          const stt = await et.SpeechToTextModule.fromModelName(cfg, vadCfg);
          loaded.set(kind, { kind, slug, stt });
        } else if (kind === 'tts') {
          const tts = await et.TextToSpeechModule.fromModelName(cfg);
          loaded.set(kind, { kind, slug, tts });
        } else if (kind === 'embed') {
          const embed = await et.TextEmbeddingsModule.fromModelName(cfg);
          loaded.set(kind, { kind, slug, embed });
        } else if (kind === 'imageEmbed') {
          const imageEmbed = await et.ImageEmbeddingsModule.fromModelName(cfg);
          loaded.set(kind, { kind, slug, imageEmbed });
        } else if (kind === 'tokenizer') {
          const tokenizer = new et.TokenizerModule();
          const src = cfg as { tokenizerSource?: string; tokenizerConfigSource?: string };
          const tokSrc = src.tokenizerSource ?? src.tokenizerConfigSource ?? '';
          await tokenizer.load({ tokenizerSource: tokSrc });
          loaded.set(kind, { kind, slug, tokenizer });
        } else {
          loaded.set(kind, { kind, slug });
        }
        engine.lastInitError = null;
        logChat('et init ok', { kind, slug, ms: Date.now() - started });
      } catch (e) {
        engine.lastInitError = e instanceof Error ? e.message : String(e);
        logChat('et init fail', { kind, slug, error: engine.lastInitError });
        throw e;
      }
    },
    async destroy(kind) {
      if (kind) await unloadKind(kind);
      else {
        for (const k of [...loaded.keys()]) await unloadKind(k);
      }
    },
    async complete({ messages, options, tools, onToken, imagePaths }) {
      const row = loaded.get('llm') ?? loaded.get('vlm');
      const llm = row?.llm;
      if (!llm) {
        return {
          success: false,
          response: '',
          error: engine.lastInitError ?? 'No chat model loaded. Get LFM2.5-VL 450M in Models.',
        };
      }
      const et = require('react-native-executorch') as typeof import('react-native-executorch');
      const maxTokens = Math.max(32, Math.min(options?.maxTokens ?? 256, 1024));
      const supportsTools = isToolCapable(row.slug);
      const llmTools = supportsTools
        ? tools?.map((t) => ({
            name: t.name,
            description: t.description,
            parameters: t.parameters,
          }))
        : undefined;
      let tokenCount = 0;
      let streamBuf = '';
      let stoppedEarly = false;
      let stopReason: 'maxTokens' | 'junk' | null = null;
      const longForm = options?.longForm ?? false;
      const sink = (t: string) => {
        tokenCount += 1;
        streamBuf += t;
        onToken?.(t);
        const leak = isTrainingLeak(streamBuf) || isScriptSoup(streamBuf);
        const visibleWords = countWords(
          visibleChatReply(streamBuf, { allowThinkFallback: longForm, minVisible: 8 }),
        );
        const hitWordCap = longForm && visibleWords >= LONG_FORM_MAX_WORDS;
        const degenerate =
          !longForm &&
          !llmTools?.length &&
          (isDegenerateText(streamBuf) || isWordSalad(streamBuf));
        if (!stoppedEarly && (tokenCount >= maxTokens || leak || degenerate || hitWordCap)) {
          stoppedEarly = true;
          stopReason = tokenCount >= maxTokens || hitWordCap ? 'maxTokens' : 'junk';
          logChat('complete interrupt', {
            reason:
              stopReason === 'maxTokens'
                ? 'maxTokens'
                : isScriptSoup(streamBuf)
                  ? 'scriptSoup'
                  : leak
                    ? 'trainingLeak'
                    : 'degenerate',
            tokens: tokenCount,
            chars: streamBuf.length,
            longForm,
          });
          try {
            llm.interrupt();
          } catch {
            /* ignore */
          }
        }
      };
      tokenSink = sink;
      llm.setTokenCallback({ tokenCallback: sink });
      const gen = row.generation;
      llm.configure({
        generationConfig: {
          temperature: options?.temperature ?? gen?.temperature ?? 0.6,
          topP: options?.topP ?? gen?.topP ?? 0.9,
          minP: gen?.minP,
          repetitionPenalty: options?.repetitionPenalty ?? gen?.repetitionPenalty ?? 1.18,
          outputTokenBatchSize: 8,
          batchTimeInterval: 80,
        },
        chatConfig: {
          ...et.DEFAULT_CHAT_CONFIG,
          contextStrategy:
            options?.contextStrategy === 'count'
              ? new et.MessageCountContextStrategy(20)
              : options?.contextStrategy === 'noop'
                ? new et.NoopContextStrategy()
                : new et.SlidingWindowContextStrategy(et.DEFAULT_CONTEXT_BUFFER_TOKENS),
        },
      });
      const lastUserIdx = (() => {
        for (let i = messages.length - 1; i >= 0; i--) {
          if (messages[i]?.role === 'user') return i;
        }
        return -1;
      })();
      const lastUser = lastUserIdx >= 0 ? messages[lastUserIdx] : undefined;
      const currentImages = (imagePaths?.length ? imagePaths : lastUser?.images)?.filter(Boolean) ?? [];
      const chat: { role: typeof messages[number]['role']; content: string; mediaPath?: string }[] = [];
      messages.forEach((m, i) => {
        if (i !== lastUserIdx) {
          chat.push({ role: m.role, content: m.content });
          return;
        }
        if (!currentImages.length) {
          chat.push({ role: m.role, content: m.content });
          return;
        }
        currentImages.forEach((path, imgIdx) => {
          const lastImg = imgIdx === currentImages.length - 1;
          chat.push({
            role: 'user',
            content: lastImg ? m.content : 'Image',
            mediaPath: path,
          });
        });
      });
      if (currentImages.length) logChat('vlm image', { count: currentImages.length, path: currentImages[0]?.slice(0, 160) });
      const timing = beginAppTiming(llm, row.slug, currentImages.length, llmTools?.length ?? 0);
      const started = Date.now();
      try {
        let response: string;
        try {
          response = await (timing
            ? timing.attempt('requested', () => llm.generate(chat, llmTools))
            : llm.generate(chat, llmTools));
        } catch (first) {
          const msg = first instanceof Error ? first.message : String(first);
          const textOnly = chat.map(({ role, content }) => ({ role, content }));
          if (currentImages.length && /read image|invalid argument/i.test(msg)) {
            logChat('complete retry without image', { error: msg, slug: row.slug });
            response = await (timing
              ? timing.attempt('without_image', () => llm.generate(textOnly, llmTools))
              : llm.generate(textOnly, llmTools));
          } else if (llmTools?.length) {
            logChat('complete retry without tools', { error: msg, slug: row.slug });
            response = await (timing
              ? timing.attempt('without_tools', () => llm.generate(chat))
              : llm.generate(chat));
          } else {
            throw first;
          }
        }
        let functionCalls: CompleteResult['functionCalls'];
        try {
          const parsed = et.parseToolCall(response);
          if (parsed.length) {
            functionCalls = parsed.map((c) => ({
              name: c.toolName,
              arguments: c.arguments as Record<string, unknown>,
            }));
          }
        } catch {
          /* not a tool payload */
        }
        const raw =
          stoppedEarly && streamBuf.trim()
            ? streamBuf
            : streamBuf.trim() && streamBuf.length < (response?.length ?? 0)
              ? streamBuf
              : response || streamBuf;
        const trimJunk = stoppedEarly && stopReason === 'junk' && !longForm;
        let cleaned = sanitizeChatReply(raw, {
          oneSentence: trimJunk,
          maxLen: trimJunk ? 120 : undefined,
        });
        if (longForm) cleaned = polishLongFormReply(cleaned);
        if (cleaned !== response) {
          logChat('complete trimmed', {
            before: (response ?? '').length,
            after: cleaned.length,
            stoppedEarly,
            stopReason,
            longForm,
          });
        }
        return {
          success: true,
          response: cleaned,
          functionCalls,
          totalTimeMs: Date.now() - started,
        };
      } catch (e) {
        const err = e as { message?: string; code?: number };
        logChat('generate threw', { message: err.message, code: err.code, slug: row.slug });
        return {
          success: false,
          response: '',
          error: e instanceof Error ? e.message : String(e),
        };
      } finally {
        timing?.finish(stoppedEarly, stopReason);
        tokenSink = undefined;
      }
    },
    async transcribe({ pcmBase64, audioPath }) {
      const stt = loaded.get('stt')?.stt;
      if (!stt) return { success: false, response: '', error: 'No STT model loaded.' };
      try {
        const wave = pcmBase64
          ? pcm16OrWavToFloat32(base64ToBytes(pcmBase64))
          : audioPath
            ? await audioPathToFloat32(audioPath)
            : null;
        if (!wave) return { success: false, response: '', error: 'No audio.' };
        const result = await stt.transcribe(wave);
        const text = typeof result === 'string' ? result : result.text;
        return { success: true, response: text };
      } catch (e) {
        return { success: false, response: '', error: e instanceof Error ? e.message : String(e) };
      }
    },
    async streamTranscribeStart() {
      const stt = loaded.get('stt')?.stt;
      if (!stt) throw new Error('No STT model loaded.');
      pending = '';
      confirmed = '';
      sttLoop = stt.stream({ useVAD: true });
      void (async () => {
        try {
          for await (const chunk of sttLoop as AsyncGenerator<{
            committed: { text?: string };
            nonCommitted: { text?: string };
          }>) {
            if (chunk.committed?.text) confirmed += chunk.committed.text;
            pending = chunk.nonCommitted?.text ?? '';
          }
        } catch {
          /* stopped */
        }
      })();
    },
    async streamTranscribeProcess(pcmBase64) {
      const stt = loaded.get('stt')?.stt;
      if (!stt) return { confirmed: '', pending: '' };
      const wave = pcm16OrWavToFloat32(base64ToBytes(pcmBase64));
      stt.streamInsert(wave);
      return { confirmed, pending };
    },
    async streamTranscribeStop() {
      const stt = loaded.get('stt')?.stt;
      stt?.streamStop();
      sttLoop = null;
      const text = confirmed;
      confirmed = '';
      pending = '';
      return { confirmed: text };
    },
    async speak(text) {
      const tts = loaded.get('tts')?.tts;
      if (!tts) {
        return { success: false, pcmBase64: '', sampleRate: 24000, error: 'No TTS voice loaded. Get a Kokoro voice in Models.' };
      }
      try {
        const wave = await tts.forward(text);
        return { success: true, pcmBase64: float32ToPcm16Base64(wave), sampleRate: 24000 };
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
      const embed = loaded.get('embed')?.embed;
      if (!embed) return [];
      const vec = await embed.forward(text);
      return Array.from(vec as Float32Array);
    },
    async imageEmbed(imagePath) {
      const mod = loaded.get('imageEmbed')?.imageEmbed;
      if (!mod) return [];
      const vec = await mod.forward(imagePath);
      return Array.from(vec as Float32Array);
    },
    async ragQuery(query, topK = 5) {
      try {
        const { retrieve } = await import('@/lib/rag');
        const chunks = await retrieve(query, topK);
        return { chunks };
      } catch {
        return { chunks: [] };
      }
    },
  };
  return engine;
}

export function toolDefsToJson(tools?: ToolDefinition[]) {
  return tools;
}
