import { cosine } from 'react-native-rag';

import { getInferenceEngine } from '@/lib/inference';
import { logChat } from '@/lib/log';
import { resolveRagEmbedSlug } from '@/lib/models/prefs';
import { WingmanEmbeddings } from '@/lib/rag/embeddings';
import { getDb } from '@/lib/storage/db';
import { capabilityIndexText } from '@/lib/capabilities/score';
import type { FlowDefinition } from '@/lib/flows/schema';

const KIND = 'flow';
const MIN_SCORE = 0.22;
const embeddings = new WingmanEmbeddings();

function blobToVec(blob: Uint8Array | null): number[] {
  if (!blob?.byteLength) return [];
  return Array.from(new Float32Array(blob.buffer, blob.byteOffset, Math.floor(blob.byteLength / 4)));
}

function sourceOf(id: string): string {
  return `flow:${id}`;
}

function indexText(flow: FlowDefinition): string {
  return capabilityIndexText({
    name: flow.name,
    description: flow.description,
    variables: flow.variables,
    examples: flow.examples,
  });
}

function keywordScore(flow: FlowDefinition, text: string): number {
  const blob = `${flow.name.replace(/_/g, ' ')} ${flow.description}`.toLowerCase();
  const words = text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);
  let n = 0;
  for (const w of words) if (blob.includes(w)) n += 1;
  return n;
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

export async function syncFlowIndex(flow: FlowDefinition): Promise<void> {
  const source = sourceOf(flow.id);
  try {
    await deleteIndexRows(source);
    if (!flow.enabled || !flow.name.trim()) return;
    if (!(await embedReady())) return;
    const { ExpoSqliteVectorStore } = await import('@/lib/rag/expo-vector-store');
    const store = new ExpoSqliteVectorStore(embeddings);
    await store.add({
      document: indexText(flow),
      metadata: { kind: KIND, source, conversationId: '', createdAt: flow.updatedAt ?? Date.now() },
    });
  } catch (e) {
    logChat('flow index fail', { id: flow.id, error: e instanceof Error ? e.message : String(e) });
  }
}

export async function removeFlowIndex(id: string): Promise<void> {
  try {
    await deleteIndexRows(sourceOf(id));
  } catch {
    /* ignore */
  }
}

export type RankedFlow = { flow: FlowDefinition; score: number };

export async function retrieveSimilarFlows(query: string, catalog: FlowDefinition[], k = 6): Promise<RankedFlow[]> {
  const q = query.trim();
  if (!q || k < 1) return [];
  const enabled = catalog.filter((f) => f.enabled && f.name.trim());
  if (!enabled.length) return [];
  if (!(await embedReady())) {
    const scored = enabled
      .map((flow) => ({ flow, score: keywordScore(flow, q) }))
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .slice(0, k);
    logChat('flow vector skip (no MiniLM)', { hits: scored.length, q: q.slice(0, 80) });
    return scored;
  }
  for (const f of enabled) await syncFlowIndex(f);
  const vec = await embeddings.embed(q);
  if (!vec.length) return [];
  const db = await getDb();
  const rows = await db.getAllAsync<{ source: string; embedding: Uint8Array | null }>(
    'SELECT source, embedding FROM rag_chunks WHERE kind = ?',
    KIND,
  );
  const byId = new Map(enabled.map((f) => [f.id, f]));
  const scored: RankedFlow[] = [];
  for (const r of rows) {
    if (!r.source.startsWith('flow:')) continue;
    const id = r.source.slice(5);
    const flow = byId.get(id);
    if (!flow) continue;
    const emb = blobToVec(r.embedding);
    const score = emb.length === vec.length ? cosine(vec, emb) : 0;
    if (score >= MIN_SCORE) scored.push({ flow, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, k);
}
