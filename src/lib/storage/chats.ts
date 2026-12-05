import { getDb } from './db';
import type { ThinkNote } from '@/lib/agent/trace';
import type { ChatRoute } from '@/lib/models/route';
import type { ToolHit } from '@/lib/tools/types';
import type { WidgetPayload } from '@/lib/widgets/kinds';
import { parseWidgets } from '@/lib/widgets/schema';

export type StoredMessage = {
  id: number;
  conversationId: string;
  role: 'system' | 'user' | 'assistant';
  content: string;
  images?: string[];
  model?: Pick<ChatRoute, 'slug' | 'name' | 'kind' | 'auto' | 'reason'>;
  tools?: ToolHit[];
  widgets?: WidgetPayload[];
  think?: ThinkNote[];
  createdAt: number;
};

function parseTools(raw: string | null | undefined): ToolHit[] | undefined {
  if (!raw) return undefined;
  try {
    const v = JSON.parse(raw) as ToolHit[];
    if (!Array.isArray(v) || !v.length) return undefined;
    return v.filter((t) => t && typeof t.name === 'string');
  } catch {
    return undefined;
  }
}

function parseWidgetsJson(raw: string | null | undefined): WidgetPayload[] | undefined {
  if (!raw) return undefined;
  try {
    const list = parseWidgets(JSON.parse(raw));
    return list.length ? list : undefined;
  } catch {
    return undefined;
  }
}

function parseThink(raw: string | null | undefined): ThinkNote[] | undefined {
  if (!raw) return undefined;
  try {
    const v = JSON.parse(raw) as ThinkNote[];
    if (!Array.isArray(v) || !v.length) return undefined;
    return v.filter((n) => n && typeof n.title === 'string');
  } catch {
    return undefined;
  }
}

function parseModel(raw: string | null | undefined): StoredMessage['model'] {
  if (!raw) return undefined;
  try {
    const v = JSON.parse(raw) as StoredMessage['model'];
    if (!v?.slug || !v.name) return undefined;
    return v;
  } catch {
    return undefined;
  }
}

function rowToMessage(r: {
  id: number;
  conversation_id: string;
  role: StoredMessage['role'];
  content: string;
  images_json: string | null;
  model_json?: string | null;
  tools_json?: string | null;
  widgets_json?: string | null;
  think_json?: string | null;
  created_at: number;
}): StoredMessage {
  return {
    id: r.id,
    conversationId: r.conversation_id,
    role: r.role,
    content: r.content,
    images: r.images_json ? (JSON.parse(r.images_json) as string[]) : undefined,
    model: parseModel(r.model_json),
    tools: parseTools(r.tools_json),
    widgets: parseWidgetsJson(r.widgets_json),
    think: parseThink(r.think_json),
    createdAt: r.created_at,
  };
}

export async function listMessages(conversationId = 'default'): Promise<StoredMessage[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    conversation_id: string;
    role: StoredMessage['role'];
    content: string;
    images_json: string | null;
    model_json: string | null;
    tools_json: string | null;
    widgets_json: string | null;
    think_json: string | null;
    created_at: number;
  }>('SELECT * FROM messages WHERE conversation_id = ? ORDER BY id ASC', conversationId);
  return rows.map(rowToMessage);
}

export async function insertMessage(msg: Omit<StoredMessage, 'id'>): Promise<number> {
  const db = await getDb();
  const result = await db.runAsync(
    'INSERT INTO messages (conversation_id, role, content, images_json, model_json, tools_json, widgets_json, think_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
    msg.conversationId,
    msg.role,
    msg.content,
    msg.images ? JSON.stringify(msg.images) : null,
    msg.model ? JSON.stringify(msg.model) : null,
    msg.tools?.length ? JSON.stringify(msg.tools) : null,
    msg.widgets?.length ? JSON.stringify(msg.widgets) : null,
    msg.think?.length ? JSON.stringify(msg.think) : null,
    msg.createdAt,
  );
  return result.lastInsertRowId;
}

export async function updateMessage(
  id: number,
  patch: Partial<Pick<StoredMessage, 'content' | 'tools' | 'widgets'>>,
): Promise<void> {
  const db = await getDb();
  if (patch.content != null) {
    await db.runAsync('UPDATE messages SET content = ? WHERE id = ?', patch.content, id);
  }
  if (patch.tools !== undefined) {
    await db.runAsync(
      'UPDATE messages SET tools_json = ? WHERE id = ?',
      patch.tools?.length ? JSON.stringify(patch.tools) : null,
      id,
    );
  }
  if (patch.widgets !== undefined) {
    await db.runAsync(
      'UPDATE messages SET widgets_json = ? WHERE id = ?',
      patch.widgets?.length ? JSON.stringify(patch.widgets) : null,
      id,
    );
  }
}

export async function deleteMessage(id: number): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM messages WHERE id = ?', id);
  try {
    await db.runAsync('DELETE FROM rag_chunks WHERE message_id = ?', id);
  } catch {
    /* ignore */
  }
}

export type ConversationPreview = {
  id: string;
  title: string;
  snippet: string;
  preview: string;
  updatedAt: number;
};

function clip(s: string, n: number) {
  const t = s.replace(/\s+/g, ' ').trim();
  return t.length > n ? `${t.slice(0, n - 1)}…` : t;
}

export async function listConversations(): Promise<ConversationPreview[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    conversation_id: string;
    title: string;
    snippet: string;
    updated_at: number;
  }>(
    `SELECT conversation_id,
            COALESCE(
              (SELECT content FROM messages AS m2
               WHERE m2.conversation_id = m.conversation_id AND m2.role = 'user'
               ORDER BY id ASC LIMIT 1),
              'New chat'
            ) AS title,
            COALESCE(
              (SELECT content FROM messages AS m3
               WHERE m3.conversation_id = m.conversation_id
               ORDER BY id DESC LIMIT 1),
              ''
            ) AS snippet,
            MAX(created_at) AS updated_at
     FROM messages AS m
     GROUP BY conversation_id
     ORDER BY updated_at DESC`,
  );
  return rows.map((r) => {
    const title = clip(r.title, 48) || 'New chat';
    const snippet = clip(r.snippet, 72);
    return {
      id: r.conversation_id,
      title,
      snippet,
      preview: title,
      updatedAt: r.updated_at,
    };
  });
}

export async function listAllMessages(): Promise<StoredMessage[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: number;
    conversation_id: string;
    role: StoredMessage['role'];
    content: string;
    images_json: string | null;
    model_json: string | null;
    tools_json: string | null;
    widgets_json: string | null;
    think_json: string | null;
    created_at: number;
  }>('SELECT * FROM messages ORDER BY id ASC');
  return rows.map(rowToMessage);
}

export async function clearMessages(conversationId = 'default'): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM messages WHERE conversation_id = ?', conversationId);
  try {
    await db.runAsync('DELETE FROM rag_chunks WHERE conversation_id = ?', conversationId);
  } catch {
    /* table may not exist yet */
  }
}

export async function deleteConversation(conversationId: string): Promise<void> {
  await clearMessages(conversationId);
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
          'INSERT INTO messages (conversation_id, role, content, images_json, model_json, tools_json, widgets_json, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
          String(m.conversation_id ?? 'default'),
          String(m.role),
          String(m.content),
          (m.images_json as string) ?? null,
          (m.model_json as string) ?? null,
          (m.tools_json as string) ?? null,
          (m.widgets_json as string) ?? null,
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
