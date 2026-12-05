import { getDb } from '@/lib/storage/db';

export type TableInfo = { name: string; type: string; count: number };

export type VecChunk = {
  id: number;
  kind: string;
  source: string;
  conversationId: string;
  messageId: number | null;
  content: string;
  dims: number;
  bytes: number;
  createdAt: number;
};

const NAME_OK = /^[A-Za-z_][A-Za-z0-9_]*$/;

function blobMeta(v: unknown): { dims: number; bytes: number } {
  if (v instanceof Uint8Array) {
    return { bytes: v.byteLength, dims: Math.floor(v.byteLength / 4) };
  }
  if (v && typeof v === 'object' && 'byteLength' in (v as object)) {
    const n = Number((v as { byteLength: number }).byteLength) || 0;
    return { bytes: n, dims: Math.floor(n / 4) };
  }
  return { dims: 0, bytes: 0 };
}

function cell(v: unknown): unknown {
  if (v == null) return v;
  if (v instanceof Uint8Array) {
    const { bytes, dims } = blobMeta(v);
    return `[blob ${bytes} bytes · ${dims} f32]`;
  }
  return v;
}

export async function listSqliteTables(): Promise<TableInfo[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ name: string; type: string }>(
    `SELECT name, type FROM sqlite_master
     WHERE type IN ('table', 'view')
       AND name NOT LIKE 'sqlite_%'
     ORDER BY name`,
  );
  const out: TableInfo[] = [];
  for (const r of rows) {
    if (!NAME_OK.test(r.name)) continue;
    try {
      const c = await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM "${r.name}"`);
      out.push({ name: r.name, type: r.type, count: c?.n ?? 0 });
    } catch {
      out.push({ name: r.name, type: r.type, count: -1 });
    }
  }
  return out;
}

export async function listSqliteRows(table: string, limit = 200): Promise<Record<string, unknown>[]> {
  if (!NAME_OK.test(table)) throw new Error('Invalid table');
  const db = await getDb();
  const rows = await db.getAllAsync<Record<string, unknown>>(`SELECT * FROM "${table}" LIMIT ?`, limit);
  return rows.map((row) => {
    const next: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(row)) next[k] = cell(v);
    return next;
  });
}

export async function listVectorKinds(): Promise<{ kind: string; count: number }[]> {
  const db = await getDb();
  return db.getAllAsync<{ kind: string; count: number }>(
    `SELECT kind, COUNT(*) AS count FROM rag_chunks GROUP BY kind ORDER BY count DESC`,
  );
}

export async function listVectorChunks(kind?: string, limit = 400): Promise<VecChunk[]> {
  const db = await getDb();
  const rows = kind
    ? await db.getAllAsync<{
        id: number;
        kind: string;
        source: string;
        conversation_id: string;
        message_id: number | null;
        content: string;
        embedding: Uint8Array | null;
        created_at: number;
      }>(
        `SELECT id, kind, source, conversation_id, message_id, content, embedding, created_at
         FROM rag_chunks WHERE kind = ? ORDER BY id DESC LIMIT ?`,
        kind,
        limit,
      )
    : await db.getAllAsync<{
        id: number;
        kind: string;
        source: string;
        conversation_id: string;
        message_id: number | null;
        content: string;
        embedding: Uint8Array | null;
        created_at: number;
      }>(
        `SELECT id, kind, source, conversation_id, message_id, content, embedding, created_at
         FROM rag_chunks ORDER BY id DESC LIMIT ?`,
        limit,
      );
  return rows.map((r) => {
    const { dims, bytes } = blobMeta(r.embedding);
    return {
      id: r.id,
      kind: r.kind,
      source: r.source,
      conversationId: r.conversation_id,
      messageId: r.message_id,
      content: r.content,
      dims,
      bytes,
      createdAt: r.created_at,
    };
  });
}

export async function vectorIndexCounts(): Promise<{ chunks: number; vec384: number | null; docs: number }> {
  const db = await getDb();
  const chunks = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM rag_chunks'))?.n ?? 0;
  let docs = 0;
  try {
    docs = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM rag_docs'))?.n ?? 0;
  } catch {
    docs = 0;
  }
  let vec384: number | null = null;
  try {
    vec384 = (await db.getFirstAsync<{ n: number }>('SELECT COUNT(*) AS n FROM rag_vec_384'))?.n ?? 0;
  } catch {
    vec384 = null;
  }
  return { chunks, vec384, docs };
}

const PROTECTED_TABLES = new Set(['settings', 'installed_models', 'sqlite_sequence']);

function rowPrimaryKey(row: Record<string, unknown>): string | number | null {
  if (row.id != null && row.id !== '') return row.id as string | number;
  if (row.slug != null && row.slug !== '') return row.slug as string;
  if (row.key != null && row.key !== '') return row.key as string;
  return null;
}

async function deleteVectorRow(id: number): Promise<void> {
  const db = await getDb();
  try {
    await db.runAsync('DELETE FROM rag_vec_384 WHERE rowid = ?', id);
  } catch {
    /* vec0 optional */
  }
  try {
    await db.runAsync('DELETE FROM rag_vec WHERE rowid = ?', id);
  } catch {
    /* legacy vec table */
  }
  await db.runAsync('DELETE FROM rag_chunks WHERE id = ?', id);
}

export async function deleteVectorChunk(id: number): Promise<void> {
  await deleteVectorRow(id);
}

export async function deleteVectorChunksByKind(kind: string): Promise<number> {
  const db = await getDb();
  const rows = await db.getAllAsync<{ id: number }>('SELECT id FROM rag_chunks WHERE kind = ?', kind);
  for (const r of rows) await deleteVectorRow(r.id);
  return rows.length;
}

export async function clearVectorStore(kind?: string): Promise<number> {
  const db = await getDb();
  const rows = kind
    ? await db.getAllAsync<{ id: number }>('SELECT id FROM rag_chunks WHERE kind = ?', kind)
    : await db.getAllAsync<{ id: number }>('SELECT id FROM rag_chunks');
  for (const r of rows) await deleteVectorRow(r.id);
  return rows.length;
}

export async function deleteSqliteRow(table: string, row: Record<string, unknown>): Promise<void> {
  if (!NAME_OK.test(table)) throw new Error('Invalid table');
  if (PROTECTED_TABLES.has(table)) throw new Error('Protected table');
  const pk = rowPrimaryKey(row);
  if (pk == null) throw new Error('Row has no primary key');
  const db = await getDb();
  const col = typeof pk === 'number' ? 'id' : row.id != null ? 'id' : row.slug != null ? 'slug' : 'key';
  await db.runAsync(`DELETE FROM "${table}" WHERE ${col} = ?`, pk);
}

export async function clearSqliteTable(table: string): Promise<number> {
  if (!NAME_OK.test(table)) throw new Error('Invalid table');
  if (PROTECTED_TABLES.has(table)) throw new Error('Protected table');
  const db = await getDb();
  const count = (await db.getFirstAsync<{ n: number }>(`SELECT COUNT(*) AS n FROM "${table}"`))?.n ?? 0;
  await db.runAsync(`DELETE FROM "${table}"`);
  return count;
}
