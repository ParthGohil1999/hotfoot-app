import { cosine } from 'react-native-rag';

import { looksLikeWeatherAsk } from '@/lib/intent/detect';
import { getInferenceEngine } from '@/lib/inference';
import { logChat } from '@/lib/log';
import { resolveRagEmbedSlug } from '@/lib/models/prefs';
import { WingmanEmbeddings } from '@/lib/rag/embeddings';
import { getDb } from '@/lib/storage/db';
import { displayTitle, isHiddenCatalogTool, type DeclarativeTool } from '@/lib/tools/types';

const KIND = 'tool';
const MIN_SCORE = 0.22;
const embeddings = new WingmanEmbeddings();

function blobToVec(blob: Uint8Array | null): number[] {
  if (!blob?.byteLength) return [];
  return Array.from(new Float32Array(blob.buffer, blob.byteOffset, Math.floor(blob.byteLength / 4)));
}

function sourceOf(id: string): string {
  return `tool:${id}`;
}

function idFromSource(source: string): string | null {
  return source.startsWith('tool:') ? source.slice(5) : null;
}

function isWeatherTool(tool: Pick<DeclarativeTool, 'id' | 'name'>): boolean {
  return tool.id === 'builtin-weather' || tool.name === 'get_weather' || /weather/i.test(tool.name);
}

function indexText(tool: DeclarativeTool): string {
  const params = tool.inputs
    .map((f) => {
      const choices = f.choices?.length ? ` choices: ${f.choices.join(', ')}` : '';
      return `${f.name}: ${f.description || f.name}${choices}`;
    })
    .join('\n');
  const extra = isWeatherTool(tool)
    ? 'weather forecast nearby local temperature humidity raining uv index'
    : '';
  return [
    displayTitle(tool),
    tool.name.replace(/_/g, ' '),
    tool.description,
    params,
    extra,
  ]
    .filter(Boolean)
    .join('\n');
}

async function embedReady(): Promise<boolean> {
  const slug = await resolveRagEmbedSlug();
  if (!slug) return false;
  try {
    await embeddings.load();
    return getInferenceEngine().loadedSlug('embed') === slug;
  } catch {
    return false;
  }
}

async function deleteIndexRows(source: string): Promise<void> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: number }>('SELECT id FROM rag_chunks WHERE kind = ? AND source = ?', KIND, source);
  for (const r of rows) {
    try {
      await db.runAsync('DELETE FROM rag_vec_384 WHERE rowid = ?', r.id);
    } catch {
      /* vec table optional */
    }
    await db.runAsync('DELETE FROM rag_chunks WHERE id = ?', r.id);
  }
}

/** Keep the vector row in sync with Tools SQLite. No-op until MiniLM is installed. */
export async function syncToolIndex(tool: DeclarativeTool): Promise<void> {
  const source = sourceOf(tool.id);
  try {
    await deleteIndexRows(source);
    if (tool.archived || !tool.enabled || isHiddenCatalogTool(tool)) return;
    if (!(await embedReady())) return;
    const { ExpoSqliteVectorStore } = await import('@/lib/rag/expo-vector-store');
    const store = new ExpoSqliteVectorStore(embeddings);
    await store.add({
      document: indexText(tool),
      metadata: {
        kind: KIND,
        source,
        conversationId: '',
        createdAt: tool.createdAt ?? Date.now(),
      },
    });
  } catch (e) {
    logChat('tool index fail', { id: tool.id, error: e instanceof Error ? e.message : String(e) });
  }
}

export async function removeToolIndex(id: string): Promise<void> {
  try {
    await deleteIndexRows(sourceOf(id));
  } catch {
    /* ignore */
  }
}

export async function ensureToolIndex(catalog: DeclarativeTool[]): Promise<void> {
  if (!(await embedReady())) return;
  const enabled = catalog.filter((t) => t.enabled && !t.archived && !isHiddenCatalogTool(t));
  const db = await getDb();
  const rows = await db.getAllAsync<{ source: string }>('SELECT source FROM rag_chunks WHERE kind = ?', KIND);
  const have = new Set(rows.map((r) => idFromSource(r.source)).filter(Boolean) as string[]);
  const want = new Set(enabled.map((t) => t.id));
  for (const id of have) {
    if (!want.has(id)) await removeToolIndex(id);
  }
  for (const tool of enabled) {
    if (!have.has(tool.id)) await syncToolIndex(tool);
  }
}

export type RankedTool = { tool: DeclarativeTool; score: number };

function forceWeatherHits(query: string, catalog: DeclarativeTool[], existing: RankedTool[]): RankedTool[] {
  if (!looksLikeWeatherAsk(query)) return existing;
  const wx = catalog.filter(isWeatherTool);
  if (!wx.length) return existing;
  const seen = new Set(existing.map((r) => r.tool.id));
  const extra = wx.filter((t) => !seen.has(t.id)).map((tool) => ({ tool, score: 1 }));
  return [...extra, ...existing];
}

/** Cosine nearest tools for this utterance. Does not mix with chat memory chunks. */
export async function retrieveSimilarTools(
  query: string,
  catalog: DeclarativeTool[],
  k = 6,
): Promise<RankedTool[]> {
  const q = query.trim();
  if (!q || k < 1) return [];
  const enabled = catalog.filter((t) => t.enabled && !t.archived && !isHiddenCatalogTool(t));
  if (!enabled.length) return [];
  if (!(await embedReady())) {
    const fallback = forceWeatherHits(q, enabled, []);
    logChat('tool vector skip (no MiniLM)', { hits: fallback.length, weather: Boolean(fallback.length), q: q.slice(0, 80) });
    return fallback.slice(0, k);
  }
  await ensureToolIndex(enabled);
  const vec = await embeddings.embed(q);
  if (!vec.length) return forceWeatherHits(q, enabled, []).slice(0, k);
  const db = await getDb();
  const rows = await db.getAllAsync<{ source: string; embedding: Uint8Array | null }>(
    'SELECT source, embedding FROM rag_chunks WHERE kind = ?',
    KIND,
  );
  const byId = new Map(enabled.map((t) => [t.id, t]));
  const scored: RankedTool[] = [];
  for (const r of rows) {
    const id = idFromSource(r.source);
    const tool = id ? byId.get(id) : undefined;
    if (!tool) continue;
    const emb = blobToVec(r.embedding);
    const score = emb.length === vec.length ? cosine(vec, emb) : 0;
    if (score >= MIN_SCORE) scored.push({ tool, score });
  }
  scored.sort((a, b) => b.score - a.score);
  const out = forceWeatherHits(q, enabled, scored).slice(0, k);
  logChat('tool vector', { hits: out.length, top: out[0]?.score ?? 0, q: q.slice(0, 80) });
  return out;
}
