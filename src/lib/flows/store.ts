import { getDb, getSetting, setSetting } from '@/lib/storage/db';
import type { FlowDefinition } from '@/lib/flows/schema';
import { emptyFlow, hackerNewsExampleFlow } from '@/lib/flows/schema';
import { syncFlowIndex, removeFlowIndex } from '@/lib/flows/embed';

const EXAMPLE_FLOW_ID = 'flow-hn-example';
const EXAMPLE_FLOW_REMOVED_KEY = 'exampleFlowRemoved';

function parseRow(row: {
  id: string;
  name: string;
  description: string;
  definition_json: string;
  enabled: number;
  cloud_id: string | null;
  updated_at: number;
}): FlowDefinition {
  try {
    const raw = JSON.parse(row.definition_json) as FlowDefinition;
    return {
      ...emptyFlow(),
      ...raw,
      id: row.id,
      name: row.name || raw.name,
      description: row.description || raw.description,
      enabled: row.enabled !== 0,
      cloudId: row.cloud_id,
      updatedAt: row.updated_at,
    };
  } catch {
    return { ...emptyFlow(), id: row.id, name: row.name, description: row.description, enabled: row.enabled !== 0 };
  }
}

export async function listFlows(): Promise<FlowDefinition[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    description: string;
    definition_json: string;
    enabled: number;
    cloud_id: string | null;
    updated_at: number;
  }>('SELECT * FROM flows ORDER BY updated_at DESC');
  return rows.map(parseRow);
}

export async function getFlow(id: string): Promise<FlowDefinition | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    id: string;
    name: string;
    description: string;
    definition_json: string;
    enabled: number;
    cloud_id: string | null;
    updated_at: number;
  }>('SELECT * FROM flows WHERE id = ?', id);
  return row ? parseRow(row) : null;
}

export async function saveFlow(flow: FlowDefinition): Promise<void> {
  const db = await getDb();
  const now = Date.now();
  const def = { ...flow, updatedAt: now };
  const json = JSON.stringify(def);
  await db.runAsync(
    `INSERT INTO flows (id, name, description, definition_json, enabled, cloud_id, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       description = excluded.description,
       definition_json = excluded.definition_json,
       enabled = excluded.enabled,
       cloud_id = excluded.cloud_id,
       updated_at = excluded.updated_at`,
    flow.id,
    flow.name,
    flow.description,
    json,
    flow.enabled ? 1 : 0,
    flow.cloudId ?? null,
    now,
  );
  void syncFlowIndex(def);
}

export async function deleteFlow(id: string): Promise<void> {
  const db = await getDb();
  await db.runAsync('DELETE FROM flows WHERE id = ?', id);
  void removeFlowIndex(id);
  if (id === EXAMPLE_FLOW_ID) {
    await setSetting(EXAMPLE_FLOW_REMOVED_KEY, '1').catch(() => {});
  }
}

export async function ensureExampleFlow(): Promise<void> {
  const removed = await getSetting(EXAMPLE_FLOW_REMOVED_KEY).catch(() => null);
  if (removed === '1') return;
  const ex = hackerNewsExampleFlow();
  const existing = await getFlow(ex.id);
  if (!existing) await saveFlow(ex);
}
