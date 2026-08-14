import { getInferenceEngine } from '@/lib/inference';
import { getDb } from '@/lib/storage/db';

export async function ingestText(source: string, content: string): Promise<void> {
  const engine = getInferenceEngine();
  const embedding = await engine.embed(content.slice(0, 2000));
  const db = await getDb();
  const blob = embedding.length
    ? new Uint8Array(new Float32Array(embedding).buffer)
    : null;
  const result = await db.runAsync(
    'INSERT INTO rag_docs (source, content, embedding, created_at) VALUES (?, ?, ?, ?)',
    source,
    content,
    blob,
    Date.now(),
  );
  if (embedding.length === 768 && blob) {
    try {
      await db.runAsync(
        'INSERT INTO rag_vec (rowid, embedding) VALUES (?, ?)',
        result.lastInsertRowId,
        blob,
      );
    } catch {
      /* vec table optional */
    }
  }
}

export async function retrieve(query: string, topK = 5) {
  const engine = getInferenceEngine();
  const cactus = await engine.ragQuery(query, topK);
  if (cactus.chunks.length) return cactus.chunks;

  const q = await engine.embed(query);
  const db = await getDb();
  const rows = await db.getAllAsync<{ source: string; content: string; embedding: Uint8Array | null }>(
    'SELECT source, content, embedding FROM rag_docs ORDER BY id DESC LIMIT 50',
  );
  const scored = rows
    .map((r) => ({
      source: r.source,
      content: r.content,
      score: cosine(q, r.embedding),
    }))
    .sort((a, b) => b.score - a.score)
    .slice(0, topK);
  return scored;
}

function cosine(a: number[], blob: Uint8Array | null): number {
  if (!blob || !a.length) return 0;
  const b = new Float32Array(blob.buffer, blob.byteOffset, Math.floor(blob.byteLength / 4));
  const n = Math.min(a.length, b.length);
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < n; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const d = Math.sqrt(na) * Math.sqrt(nb);
  return d ? dot / d : 0;
}
