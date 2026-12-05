import { getDb } from '@/lib/storage/db';
import { isHiddenCatalogTool, parseToolDefinition, serializeToolDefinition, type DeclarativeTool } from '@/lib/tools/types';

type ToolRow = {
  id: string;
  name: string;
  description: string;
  definition_json: string;
  needs_network: number;
  created_at: number;
  archived?: number;
  published_id?: string | null;
};

function fromRow(r: ToolRow): DeclarativeTool {
  const tool = parseToolDefinition(r.id, r.name, r.description, r.definition_json, r.needs_network);
  tool.createdAt = r.created_at;
  tool.archived = r.archived === 1 || tool.archived;
  tool.publishedId = r.published_id ?? tool.publishedId ?? null;
  return tool;
}

async function allRows(): Promise<DeclarativeTool[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<ToolRow>('SELECT * FROM tools ORDER BY created_at DESC');
  return rows.map(fromRow).filter((t) => !isHiddenCatalogTool(t));
}

/** Chat / Auto — skip archived leftovers. */
export async function listTools(): Promise<DeclarativeTool[]> {
  return (await allRows()).filter((t) => !t.archived);
}

/** Tools screen — includes archived. */
export async function listLocalTools(): Promise<DeclarativeTool[]> {
  return allRows();
}

export async function getTool(id: string): Promise<DeclarativeTool | null> {
  const db = await getDb();
  const r = await db.getFirstAsync<ToolRow>('SELECT * FROM tools WHERE id = ?', id);
  if (!r) return null;
  const tool = fromRow(r);
  if (isHiddenCatalogTool(tool)) return null;
  return tool;
}

export async function saveTool(tool: DeclarativeTool): Promise<void> {
  const db = await getDb();
  const created = tool.createdAt ?? Date.now();
  await db.runAsync(
    `INSERT INTO tools (id, name, description, definition_json, needs_network, created_at, archived, published_id)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name=excluded.name,
       description=excluded.description,
       definition_json=excluded.definition_json,
       needs_network=excluded.needs_network,
       archived=excluded.archived,
       published_id=excluded.published_id`,
    tool.id,
    tool.name,
    tool.description,
    serializeToolDefinition(tool),
    tool.needsNetwork ? 1 : 0,
    created,
    tool.archived ? 1 : 0,
    tool.publishedId ?? null,
  );
  void import('@/lib/tools/embed').then((m) => m.syncToolIndex({ ...tool, createdAt: created })).catch(() => {});
}

export async function deleteTool(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM tools WHERE id = ? AND id NOT LIKE ?', id, 'builtin-%');
  void import('@/lib/tools/embed').then((m) => m.removeToolIndex(id)).catch(() => {});
}

export async function setToolEnabled(id: string, enabled: boolean): Promise<void> {
  const tool = await getTool(id);
  if (!tool) return;
  tool.enabled = enabled;
  await saveTool(tool);
}

export async function archiveTools(ids: string[], archived: boolean): Promise<void> {
  for (const id of ids) {
    if (id.startsWith('builtin-')) continue;
    const tool = await getTool(id);
    if (!tool) continue;
    tool.archived = archived;
    if (archived) tool.enabled = false;
    await saveTool(tool);
  }
}

export async function setPublishedId(id: string, publishedId: string): Promise<void> {
  const tool = await getTool(id);
  if (!tool) return;
  tool.publishedId = publishedId;
  await saveTool(tool);
}

export async function deleteTools(ids: string[]): Promise<void> {
  for (const id of ids) await deleteTool(id);
}
