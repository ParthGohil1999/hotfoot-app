import { cosine } from 'react-native-rag';

import { getInferenceEngine } from '@/lib/inference';
import { logChat } from '@/lib/log';
import { resolveRagEmbedSlug } from '@/lib/models/prefs';
import { WingmanEmbeddings } from '@/lib/rag/embeddings';
import { getDb } from '@/lib/storage/db';
import type { McpToolEntry } from '@/lib/mcp/types';

const KIND = 'mcp_tool';
const MIN_SCORE = 0.22;
const embeddings = new WingmanEmbeddings();

function blobToVec(blob: Uint8Array | null): number[] {
  if (!blob?.byteLength) return [];
  return Array.from(new Float32Array(blob.buffer, blob.byteOffset, Math.floor(blob.byteLength / 4)));
}

function sourceOf(id: string): string {
  return `mcp:${id}`;
}

function indexText(m: McpToolEntry): string {
  return [m.name.replace(/_/g, ' '), m.description].join('\n');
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
      /* optional */
    }
    await db.runAsync('DELETE FROM rag_chunks WHERE id = ?', r.id);
  }
}

export async function syncMcpToolIndex(m: McpToolEntry): Promise<void> {
  const source = sourceOf(m.mcpToolId);
  try {
    await deleteIndexRows(source);
    if (!m.enabled) return;
    if (!(await embedReady())) return;
    const { ExpoSqliteVectorStore } = await import('@/lib/rag/expo-vector-store');
    const store = new ExpoSqliteVectorStore(embeddings);
    await store.add({
      document: indexText(m),
      metadata: { kind: KIND, source, conversationId: '', createdAt: Date.now() },
    });
  } catch (e) {
    logChat('mcp index fail', { id: m.mcpToolId, error: e instanceof Error ? e.message : String(e) });
  }
}

export async function removeMcpToolIndex(id: string): Promise<void> {
  try {
    await deleteIndexRows(sourceOf(id));
  } catch {
    /* ignore */
  }
}

export type RankedMcpTool = { tool: McpToolEntry; score: number };

export async function retrieveSimilarMcpTools(
  query: string,
  catalog: McpToolEntry[],
  k = 6,
): Promise<RankedMcpTool[]> {
  const q = query.trim();
  if (!q || k < 1) return [];
  const enabled = catalog.filter((t) => t.enabled);
  if (!enabled.length || !(await embedReady())) return [];
  for (const t of enabled) await syncMcpToolIndex(t);
  const vec = await embeddings.embed(q);
  if (!vec.length) return [];
  const db = await getDb();
  const rows = await db.getAllAsync<{ source: string; embedding: Uint8Array | null }>(
    'SELECT source, embedding FROM rag_chunks WHERE kind = ?',
    KIND,
  );
  const byId = new Map(enabled.map((t) => [t.mcpToolId, t]));
  const scored: RankedMcpTool[] = [];
  for (const r of rows) {
    if (!r.source.startsWith('mcp:')) continue;
    const id = r.source.slice(4);
    const tool = byId.get(id);
    if (!tool) continue;
    const emb = blobToVec(r.embedding);
    const score = emb.length === vec.length ? cosine(vec, emb) : 0;
    if (score >= MIN_SCORE) scored.push({ tool, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, k);
}
