import { getDb } from '@/lib/storage/db';

import type { DeclarativeTool } from './types';

export async function listTools(): Promise<DeclarativeTool[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    description: string;
    definition_json: string;
    needs_network: number;
  }>('SELECT * FROM tools ORDER BY created_at DESC');
  return rows.map((r) => {
    const def = JSON.parse(r.definition_json) as Pick<DeclarativeTool, 'action' | 'params'>;
    return {
      id: r.id,
      name: r.name,
      description: r.description,
      needsNetwork: Boolean(r.needs_network),
      action: def.action,
      params: def.params,
    };
  });
}

export async function saveTool(tool: DeclarativeTool): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    'INSERT INTO tools (id, name, description, definition_json, needs_network, created_at) VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET name=excluded.name, description=excluded.description, definition_json=excluded.definition_json, needs_network=excluded.needs_network',
    tool.id,
    tool.name,
    tool.description,
    JSON.stringify({ action: tool.action, params: tool.params }),
    tool.needsNetwork ? 1 : 0,
    Date.now(),
  );
}

export async function deleteTool(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM tools WHERE id = ?', id);
}
