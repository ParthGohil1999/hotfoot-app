import { cosine } from 'react-native-rag';

import { capabilityIndexText } from '@/lib/capabilities/score';
import { listCatalogCapabilities } from '@/lib/capabilities/catalog-list';
import { getInferenceEngine } from '@/lib/inference';
import { logChat } from '@/lib/log';
import { resolveRagEmbedSlug } from '@/lib/models/prefs';
import { WingmanEmbeddings } from '@/lib/rag/embeddings';
import { getDb } from '@/lib/storage/db';
import type { CapabilityDefinition } from '@/lib/capabilities/schema';

const KIND = 'capability';
const MIN_SCORE = 0.22;
const embeddings = new WingmanEmbeddings();

function blobToVec(blob: Uint8Array | null): number[] {
  if (!blob?.byteLength) return [];
  return Array.from(new Float32Array(blob.buffer, blob.byteOffset, Math.floor(blob.byteLength / 4)));
}

function sourceOf(id: string, kind: string): string {
  return `${kind}:${id}`;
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

export async function syncCapabilityIndex(cap: CapabilityDefinition): Promise<void> {
  const source = sourceOf(cap.id, cap.kind);
  try {
    await deleteIndexRows(source);
    if (!cap.enabled || !cap.name.trim()) return;
    if (!(await embedReady())) return;
    const { ExpoSqliteVectorStore } = await import('@/lib/rag/expo-vector-store');
    const store = new ExpoSqliteVectorStore(embeddings);
    await store.add({
      document: capabilityIndexText({
        name: cap.name,
        description: cap.description,
        variables: cap.variables,
        examples: cap.examples,
        triggers: cap.triggers,
      }),
      metadata: { kind: KIND, source, conversationId: '', createdAt: cap.updatedAt ?? Date.now() },
    });
  } catch (e) {
    logChat('capability index fail', { id: cap.id, error: e instanceof Error ? e.message : String(e) });
  }
}

export async function ensureCapabilityIndex(caps: CapabilityDefinition[]): Promise<void> {
  for (const c of caps.filter((x) => x.enabled && x.name.trim())) {
    await syncCapabilityIndex(c);
  }
}

export type RankedCapability = { cap: CapabilityDefinition; score: number };

export async function retrieveSimilarCapabilities(
  query: string,
  catalog: CapabilityDefinition[],
  k = 8,
): Promise<RankedCapability[]> {
  const q = query.trim();
  if (!q || k < 1) return [];
  const enabled = catalog.filter((c) => c.enabled && c.name.trim());
  if (!enabled.length) return [];
  if (!(await embedReady())) {
    logChat('capability vector skip (no MiniLM)', { q: q.slice(0, 80) });
    return [];
  }
  await ensureCapabilityIndex(enabled);
  const vec = await embeddings.embed(q);
  if (!vec.length) return [];
  const db = await getDb();
  const rows = await db.getAllAsync<{ source: string; embedding: Uint8Array | null }>(
    'SELECT source, embedding FROM rag_chunks WHERE kind = ?',
    KIND,
  );
  const byKey = new Map(enabled.map((c) => [`${c.kind}:${c.id}`, c]));
  const scored: RankedCapability[] = [];
  for (const r of rows) {
    const cap = byKey.get(r.source);
    if (!cap) continue;
    const emb = blobToVec(r.embedding);
    const score = emb.length === vec.length ? cosine(vec, emb) : 0;
    if (score >= MIN_SCORE) scored.push({ cap, score });
  }
  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, k);
}

/** Load all enabled capabilities for unified retrieve. */
export async function listIndexedCapabilities(): Promise<CapabilityDefinition[]> {
  return listCatalogCapabilities();
}
