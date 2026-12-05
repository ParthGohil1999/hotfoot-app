import type { Embeddings, GetResult, QueryResult, VectorStore } from 'react-native-rag';
import { cosine } from 'react-native-rag';

import { getDb } from '@/lib/storage/db';

export const EMBED_DIM = 384;
const SCAN_CAP = 400;

function blobToVec(blob: Uint8Array | null): number[] {
  if (!blob?.byteLength) return [];
  return Array.from(new Float32Array(blob.buffer, blob.byteOffset, Math.floor(blob.byteLength / 4)));
}

function vecToBlob(vec: number[]): Uint8Array {
  return new Uint8Array(new Float32Array(vec).buffer);
}

function rowToResult(r: {
  id: number;
  content: string;
  embedding: Uint8Array | null;
  source: string;
  conversation_id: string;
  message_id: number | null;
  kind: string;
  created_at: number;
}): GetResult {
  return {
    id: String(r.id),
    document: r.content,
    embedding: blobToVec(r.embedding),
    metadata: {
      source: r.source,
      conversationId: r.conversation_id,
      messageId: r.message_id,
      kind: r.kind,
      createdAt: r.created_at,
    },
  };
}

export class ExpoSqliteVectorStore implements VectorStore {
  constructor(private embeddings: Embeddings) {}

  async load() {
    await this.embeddings.load();
    return this;
  }

  async unload() {
    await this.embeddings.unload();
  }

  async add(params: {
    id?: string;
    document?: string;
    embedding?: number[];
    metadata?: Record<string, unknown>;
  }): Promise<string> {
    const text = params.document ?? '';
    const vec = params.embedding ?? (text ? await this.embeddings.embed(text) : []);
    if (vec.length && vec.length !== EMBED_DIM) return params.id ?? '';
    const db = await getDb();
    const meta = params.metadata ?? {};
    const result = await db.runAsync(
      `INSERT INTO rag_chunks (conversation_id, message_id, kind, source, content, embedding, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      String(meta.conversationId ?? ''),
      meta.messageId != null ? Number(meta.messageId) : null,
      String(meta.kind ?? 'file'),
      String(meta.source ?? ''),
      text,
      vec.length ? vecToBlob(vec) : null,
      Number(meta.createdAt ?? Date.now()),
    );
    const id = String(result.lastInsertRowId);
    if (vec.length === EMBED_DIM) {
      try {
        await db.runAsync('INSERT INTO rag_vec_384 (rowid, embedding) VALUES (?, ?)', result.lastInsertRowId, vecToBlob(vec));
      } catch {
        /* cosine fallback */
      }
    }
    return params.id ?? id;
  }

  async update(params: {
    id: string;
    document?: string;
    embedding?: number[];
    metadata?: Record<string, unknown>;
  }): Promise<void> {
    const db = await getDb();
    const text = params.document;
    const vec = params.embedding ?? (text ? await this.embeddings.embed(text) : undefined);
    if (text != null) {
      await db.runAsync('UPDATE rag_chunks SET content = ? WHERE id = ?', text, Number(params.id));
    }
    if (vec) {
      await db.runAsync('UPDATE rag_chunks SET embedding = ? WHERE id = ?', vecToBlob(vec), Number(params.id));
    }
  }

  async delete(params: { predicate: (value: GetResult) => boolean }): Promise<void> {
    const rows = await this.scan(undefined, 5000);
    const db = await getDb();
    for (const r of rows) {
      if (params.predicate(r)) {
        await db.runAsync('DELETE FROM rag_chunks WHERE id = ?', Number(r.id));
      }
    }
  }

  async query(params: {
    queryText?: string;
    queryEmbedding?: number[];
    nResults?: number;
    predicate?: (value: QueryResult) => boolean;
  }): Promise<QueryResult[]> {
    const q = params.queryEmbedding ?? (params.queryText ? await this.embeddings.embed(params.queryText) : []);
    const n = params.nResults ?? 5;
    const rows = await this.scan(undefined, SCAN_CAP);
    const scored: QueryResult[] = rows
      .map((r) => ({
        ...r,
        similarity: r.embedding.length && q.length ? cosine(q, r.embedding) : 0,
      }))
      .filter((r) => (params.predicate ? params.predicate(r) : true))
      .sort((a, b) => b.similarity - a.similarity)
      .slice(0, n);
    return scored;
  }

  async scan(
    range?: { from: number; to: number },
    limit = SCAN_CAP,
  ): Promise<GetResult[]> {
    const db = await getDb();
    const rows = range
      ? await db.getAllAsync<{
          id: number;
          content: string;
          embedding: Uint8Array | null;
          source: string;
          conversation_id: string;
          message_id: number | null;
          kind: string;
          created_at: number;
        }>(
          `SELECT * FROM rag_chunks WHERE kind NOT IN ('tool', 'flow', 'mcp_tool') AND created_at >= ? AND created_at <= ? ORDER BY created_at DESC LIMIT ?`,
          range.from,
          range.to,
          limit,
        )
      : await db.getAllAsync<{
          id: number;
          content: string;
          embedding: Uint8Array | null;
          source: string;
          conversation_id: string;
          message_id: number | null;
          kind: string;
          created_at: number;
        }>(`SELECT * FROM rag_chunks WHERE kind NOT IN ('tool', 'flow', 'mcp_tool') ORDER BY created_at DESC LIMIT ?`, limit);
    return rows.map(rowToResult);
  }
}
