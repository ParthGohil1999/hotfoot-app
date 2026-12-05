import type { ModelCard, ModelKind } from '@/lib/inference/types';
import { STARTER_MODELS } from '@/lib/models/et-catalog';
import { suggestForNeed } from '@/lib/models/capabilities';
import { listInstalled } from '@/lib/models/registry';
import { getSetting, setSetting } from '@/lib/storage/db';

export const RAG_EMBED_DIM = 384;
export const CHAT_PREF_AUTO = 'auto';

const CHAT_KEY = 'chatModelSlug';
const RAG_KEY = 'ragEmbedSlug';

export function isRagEmbedCard(card: ModelCard): boolean {
  return card.kind === 'embed' && card.embedDim === RAG_EMBED_DIM;
}

export function cardForSlug(slug: string): ModelCard | undefined {
  return STARTER_MODELS.find((m) => m.slug === slug);
}

export function suggestCatalogModel(kind: 'llm' | 'vlm'): ModelCard {
  return suggestForNeed(kind);
}

export async function getChatModelPref(): Promise<string> {
  const v = await getSetting(CHAT_KEY).catch(() => null);
  return v?.trim() || CHAT_PREF_AUTO;
}

export async function setChatModelPref(slug: string): Promise<void> {
  await setSetting(CHAT_KEY, slug);
}

export async function listInstalledChat(): Promise<{ slug: string; kind: 'llm' | 'vlm'; path: string }[]> {
  const rows = await listInstalled().catch(() => []);
  return rows
    .filter((r) => r.kind === 'llm' || r.kind === 'vlm')
    .map((r) => ({ slug: r.slug, kind: r.kind as 'llm' | 'vlm', path: r.path }));
}

export async function resolveChatPref(): Promise<string> {
  const pref = await getChatModelPref();
  const chats = await listInstalledChat();
  if (pref !== CHAT_PREF_AUTO && chats.some((c) => c.slug === pref)) return pref;
  if (pref !== CHAT_PREF_AUTO) await setChatModelPref(CHAT_PREF_AUTO).catch(() => {});
  return CHAT_PREF_AUTO;
}

export async function getRagEmbedSlugRaw(): Promise<string | null> {
  const v = await getSetting(RAG_KEY).catch(() => null);
  return v?.trim() || null;
}

export async function setRagEmbedSlug(slug: string): Promise<void> {
  await setSetting(RAG_KEY, slug);
}

export async function listInstalledRagEmbeds(): Promise<{ slug: string; path: string }[]> {
  const rows = await listInstalled().catch(() => []);
  return rows.filter((r) => {
    const card = cardForSlug(r.slug);
    return card ? isRagEmbedCard(card) : false;
  });
}

/** Installed 384-d embedder chosen for RAG, or the first 384-d on disk. */
export async function resolveRagEmbedSlug(): Promise<string | null> {
  const installed = await listInstalledRagEmbeds();
  if (!installed.length) return null;
  const saved = await getRagEmbedSlugRaw();
  if (saved && installed.some((r) => r.slug === saved)) return saved;
  const next = installed[0].slug;
  if (saved !== next) await setRagEmbedSlug(next).catch(() => {});
  return next;
}

export function sortSmallFirst<T extends { slug: string; kind: string }>(rows: T[], kinds: ModelKind[]): T[] {
  return [...rows].sort((a, b) => {
    const preferSmall = (slug: string) => (/450m|135m|0-6b|tiny/i.test(slug) ? 0 : 1);
    const bySize = preferSmall(a.slug) - preferSmall(b.slug);
    if (bySize) return bySize;
    return kinds.indexOf(a.kind as ModelKind) - kinds.indexOf(b.kind as ModelKind);
  });
}
