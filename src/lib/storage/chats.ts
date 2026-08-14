import { getDb } from './db';

export type StoredMessage = {
  id: number;
  conversationId: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
  images?: string[];
  createdAt: number;
};

export async function listMessages(conversationId = 'default'): Promise<StoredMessage[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    conversation_id: string;
    role: StoredMessage['role'];
    content: string;
    images_json: string | null;
    created_at: number;
  }>('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id ASC', conversationId);
  return rows.map((r) => ({
    id: r.id,
    conversationId: r.conversation_id,
    role: r.role,
    content: r.content,
    images: r.images_json ? (JSON.parse(r.images_json) as string[]) : undefined,
    createdAt: r.created_at,
  }));
}

export async function insertMessage(msg: Omit<StoredMessage, 'id'>): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO messages (conversation_id, role, content, images_json, created_at) VALUES (?, ?, ?, ?, ?)',
    msg.conversationId,
    msg.role,
    msg.content,
    msg.images ? JSON.stringify(msg.images) : null,
    msg.createdAt,
  );
}

export async function clearMessages(conversationId = 'default'): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM messages WHERE conversation_id = ?', conversationId);
}

export async function exportAllJson(): Promise<string> {
  const db = await getDb();
  const messages = await db.getAllAsync('SELECT * FROM messages');
  const tools = await db.getAllAsync('SELECT * FROM tools');
  return JSON.stringify({ exportedAt: Date.now(), messages, tools }, null, 2);
}

export async function importAllJson(raw: string): Promise<void> {
  const data = JSON.parse(raw) as { messages?: Record<string, unknown>[]; tools?: Record<string, unknown>[] };
  const db = await getDb();
  await db.withTransactionAsync(async () => {
    if (data.messages) {
      await db.execAsync('DELETE FROM messages');
      for (const m of data.messages) {
        await db.runAsync(
          'INSERT INTO messages (conversation_id, role, content, images_json, created_at) VALUES (?, ?, ?, ?, ?)',
          String(m.conversation_id ?? 'default'),
          String(m.role),
          String(m.content),
          (m.images_json as string) ?? null,
          Number(m.created_at ?? Date.now()),
        );
      }
    }
    if (data.tools) {
      await db.execAsync('DELETE FROM tools');
      for (const t of data.tools) {
        await db.runAsync(
          'INSERT INTO tools (id, name, description, definition_json, needs_network, created_at) VALUES (?, ?, ?, ?, ?, ?)',
          String(t.id),
          String(t.name),
          String(t.description),
          String(t.definition_json),
          Number(t.needs_network ?? 0),
          Number(t.created_at ?? Date.now()),
        );
      }
    }
  });
}
