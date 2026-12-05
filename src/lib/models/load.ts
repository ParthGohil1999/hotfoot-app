import { getInferenceEngine } from '@/lib/inference';
import type { ModelKind } from '@/lib/inference/types';
import { suggestForNeed, type ModelNeed } from '@/lib/models/capabilities';
import {
  cardForSlug,
  CHAT_PREF_AUTO,
  resolveChatPref,
  resolveRagEmbedSlug,
  listInstalledChat,
} from '@/lib/models/prefs';
import { listInstalled } from '@/lib/models/registry';
import { routeChatModel, type ChatRoute } from '@/lib/models/route';
import type { TurnFile } from '@/lib/intent/detect';

let inflight: Promise<void> | null = null;
const failedPaths = new Set<string>();

const CHAT_KINDS: ModelKind[] = ['llm', 'vlm'];

let voiceSessionActive = false;

export function setVoiceSessionActive(active: boolean) {
  voiceSessionActive = active;
}

export function isVoiceSessionActive() {
  return voiceSessionActive;
}

/** Load Whisper or Kokoro; ExecuTorch unloads other heavy models automatically. */
export async function ensureVoiceModels(
  kinds: ('stt' | 'tts')[],
  opts?: { retryFailed?: boolean },
): Promise<void> {
  if (!kinds.length) return;
  await ensureLocalModelsLoaded({ kinds: kinds as ModelKind[], retryFailed: opts?.retryFailed ?? false });
}

/** Load STT for an active voice session — chat models must yield first. */
export async function ensureSttForVoice(): Promise<void> {
  const engine = getInferenceEngine();
  if (!engine.isNativeAvailable) {
    throw new Error('Voice mode requires a development build with ExecuTorch.');
  }
  if (engine.isLoaded('stt')) return;

  const installed = await listInstalled();
  if (!installed.some((r) => r.kind === 'stt')) {
    throw new ChatModelNeedError('stt');
  }

  // Only one heavy model at a time — free the chat slot before loading Whisper.
  for (const k of CHAT_KINDS) {
    if (engine.isLoaded(k)) await engine.destroy(k);
  }

  // Clear failed STT slugs so a retry can succeed after a transient load error.
  for (const row of installed.filter((r) => r.kind === 'stt')) {
    failedPaths.delete(row.path);
    failedPaths.delete(row.slug);
  }

  await ensureVoiceModels(['stt'], { retryFailed: true });

  if (!engine.isLoaded('stt')) {
    throw new ChatModelNeedError('stt', true);
  }
}

export async function unloadVoiceModels(kinds: ('stt' | 'tts')[]): Promise<void> {
  const engine = getInferenceEngine();
  for (const k of kinds) {
    if (engine.isLoaded(k)) await engine.destroy(k);
  }
}

export function invalidateLoadedModels() {
  inflight = null;
  failedPaths.clear();
}

export class ChatModelNeedError extends Error {
  need: ModelNeed;
  suggestSlug: string;
  suggestName: string;
  constructor(need: ModelNeed, public alreadyInstalled = false) {
    const suggest = suggestForNeed(need);
    const labels: Record<ModelNeed, string> = {
      llm: 'chat (LLM)',
      vlm: 'vision (VLM)',
      tools: 'tool-calling (Hammer)',
      stt: 'speech-to-text',
      ocr: 'OCR',
      t2i: 'image generation',
      classify: 'image classify',
      detect: 'object detect',
    };
    const kindLabel = labels[need];
    super(
      alreadyInstalled && need === 'vlm'
        ? `This model cannot see photos. Choose Auto or a vision model, or download ${suggest.name} from Models.`
        : `You need ${kindLabel} for this message. Get ${suggest.name} from Models.`,
    );
    this.need = need;
    this.suggestSlug = suggest.slug;
    this.suggestName = suggest.name.replace(/\s+quantized$/i, '');
  }
}

export { type ModelNeed };

function loadOnce(kinds: ModelKind[]): Promise<void> {
  const engine = getInferenceEngine();
  inflight = (async () => {
    if (!engine.isNativeAvailable) return;
    if (kinds.length === 1 && kinds[0] === 'embed') {
      const want = await resolveRagEmbedSlug();
      if (!want) return;
      if (engine.loadedSlug('embed') === want) return;
      if (engine.isLoaded('embed')) await engine.destroy('embed');
      if (failedPaths.has(want)) return;
      try {
        await engine.init('embed', want);
      } catch {
        failedPaths.add(want);
      }
      return;
    }
    const chat = kinds.some((k) => CHAT_KINDS.includes(k));
    if (chat && !voiceSessionActive) {
      for (const k of ['stt', 'tts', 't2i', 'detect', 'instanceSeg'] as ModelKind[]) {
        if (engine.isLoaded(k)) await engine.destroy(k);
      }
    }
    const rows = await listInstalled();
    const wanted = rows.filter((row) => kinds.includes(row.kind as ModelKind));
    wanted.sort((a, b) => {
      const preferSmall = (slug: string) => (/450m|135m|0-6b|tiny/i.test(slug) ? 0 : 1);
      const bySize = preferSmall(a.slug) - preferSmall(b.slug);
      if (bySize) return bySize;
      return kinds.indexOf(a.kind as ModelKind) - kinds.indexOf(b.kind as ModelKind);
    });
    for (const row of wanted) {
      if (chat && (engine.isLoaded('llm') || engine.isLoaded('vlm'))) break;
      if (engine.isLoaded(row.kind as ModelKind)) continue;
      if (failedPaths.has(row.path)) continue;
      try {
        await engine.init(row.kind as ModelKind, row.path);
      } catch {
        failedPaths.add(row.path);
      }
    }
  })().finally(() => {
    inflight = null;
  });
  return inflight;
}

export function ensureLocalModelsLoaded(opts?: { retryFailed?: boolean; kinds?: ModelKind[] }): Promise<void> {
  const engine = getInferenceEngine();
  const kinds = opts?.kinds ?? CHAT_KINDS;
  const embedOnly = kinds.length === 1 && kinds[0] === 'embed';
  if (!embedOnly && kinds.some((k) => engine.isLoaded(k))) {
    return Promise.resolve();
  }
  if (embedOnly && engine.loadedSlug('embed')) {
    return resolveRagEmbedSlug().then((want) => {
      if (want && engine.loadedSlug('embed') === want) return;
      if (opts?.retryFailed) failedPaths.clear();
      if (inflight) return inflight.then(() => loadOnce(kinds));
      return loadOnce(kinds);
    });
  }
  if (opts?.retryFailed) failedPaths.clear();
  const after = (): Promise<void> | void => {
    if (!embedOnly && kinds.some((k) => engine.isLoaded(k))) return;
    if (opts?.retryFailed) failedPaths.clear();
    return loadOnce(kinds);
  };
  if (inflight) return inflight.then(after);
  return loadOnce(kinds);
}

async function auxInstalled() {
  const rows = await listInstalled().catch(() => []);
  return rows.map((r) => ({ slug: r.slug, kind: r.kind }));
}

export async function previewChatRoute(opts: {
  text?: string;
  hasImages: boolean;
  files?: TurnFile[];
  audio?: string[];
}): Promise<ChatRoute | null> {
  const chats = await listInstalledChat();
  if (!chats.length && !opts.hasImages && !opts.audio?.length) return null;
  const pref = await resolveChatPref();
  const route = routeChatModel({
    pref,
    autoSlug: CHAT_PREF_AUTO,
    text: opts.text ?? '',
    hasImages: opts.hasImages,
    files: opts.files,
    audio: opts.audio,
    installed: chats,
    aux: await auxInstalled(),
  });
  if (!route.slug) return null;
  return route;
}

export async function ensureChatModelLoaded(opts: {
  text?: string;
  hasImages: boolean;
  files?: TurnFile[];
  audio?: string[];
  toolHints?: { name: string; description: string }[];
  toolMatchScore?: number;
  flowHints?: { name: string; description: string }[];
  flowMatchScore?: number;
}): Promise<ChatRoute> {
  const engine = getInferenceEngine();
  const chats = await listInstalledChat();
  const pref = await resolveChatPref();
  const route = routeChatModel({
    pref,
    autoSlug: CHAT_PREF_AUTO,
    text: opts.text ?? '',
    hasImages: opts.hasImages,
    files: opts.files,
    audio: opts.audio,
    toolHints: opts.toolHints,
    toolMatchScore: opts.toolMatchScore,
    flowHints: opts.flowHints,
    flowMatchScore: opts.flowMatchScore,
    installed: chats,
    aux: await auxInstalled(),
  });

  if (route.need === 'stt') throw new ChatModelNeedError('stt');
  if (route.need) throw new ChatModelNeedError(route.need, route.need === 'vlm' && chats.some((c) => c.kind === 'vlm'));
  if (!route.slug) {
    throw new ChatModelNeedError(opts.hasImages ? 'vlm' : 'llm');
  }
  if (opts.hasImages && route.kind !== 'vlm' && route.prepass !== 'ocr') {
    throw new ChatModelNeedError('vlm', chats.some((c) => c.kind === 'vlm'));
  }

  const kind = route.kind;
  const slug = route.slug;
  if (engine.loadedSlug(kind) === slug) return route;
  if (failedPaths.has(slug)) throw new Error(`Could not load ${cardForSlug(slug)?.name ?? slug}.`);
  const run = async () => {
    if (!engine.isNativeAvailable) return;
    try {
      await engine.init(kind, slug);
    } catch (e) {
      failedPaths.add(slug);
      throw e;
    }
  };
  if (inflight) await inflight;
  inflight = run().finally(() => {
    inflight = null;
  });
  await inflight;
  if (engine.loadedSlug(kind) !== slug) {
    throw new Error(engine.lastInitError ?? `Could not load ${cardForSlug(slug)?.name ?? slug}.`);
  }
  return route;
}
