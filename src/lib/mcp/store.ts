import { getDb } from '@/lib/storage/db';
import { mcpToolName, type McpServer, type McpToolEntry } from '@/lib/mcp/types';
import { syncMcpToolIndex, removeMcpToolIndex } from '@/lib/mcp/embed';

function parseServer(row: {
  id: string;
  name: string;
  url: string;
  transport: string;
  headers_json: string;
  enabled: number;
  last_error: string | null;
  created_at: number;
}): McpServer {
  return {
    id: row.id,
    name: row.name,
    url: row.url,
    transport: row.transport === 'sse' ? 'sse' : 'streamable',
    headersJson: row.headers_json ?? '{}',
    enabled: row.enabled !== 0,
    lastError: row.last_error,
    createdAt: row.created_at,
  };
}

function parseTool(row: {
  id: string;
  server_id: string;
  name: string;
  raw_name: string;
  description: string;
  schema_json: string;
  enabled: number;
  needs_approval: number;
}): McpToolEntry {
  let schema = {
    type: 'object' as const,
    properties: {} as Record<string, { type: string; description: string }>,
    required: [] as string[],
  };
  try {
    schema = JSON.parse(row.schema_json);
  } catch {
    /* default */
  }
  return {
    mcpToolId: row.id,
    serverId: row.server_id,
    name: row.name,
    rawName: row.raw_name,
    description: row.description,
    inputSchema: schema,
    enabled: row.enabled !== 0,
    needsApproval: row.needs_approval !== 0,
  };
}

export async function listMcpServers(): Promise<McpServer[]> {
  const db = await getDb();
  const rows = await db.getAllAsync<{
    id: string;
    name: string;
    url: string;
    transport: string;
    headers_json: string;
    enabled: number;
    last_error: string | null;
    created_at: number;
  }>('SELECT * FROM mcp_servers ORDER BY created_at DESC');
  return rows.map(parseServer);
}

export async function saveMcpServer(server: Omit<McpServer, 'lastError' | 'createdAt'> & { lastError?: string | null }): Promise<void> {
  const db = await getDb();
  await db.runAsync(
    `INSERT INTO mcp_servers (id, name, url, transport, headers_json, enabled, last_error, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       name = excluded.name,
       url = excluded.url,
       transport = excluded.transport,
       headers_json = excluded.headers_json,
       enabled = excluded.enabled,
       last_error = excluded.last_error`,
    server.id,
    server.name,
    server.url,
    server.transport,
    server.headersJson,
    server.enabled ? 1 : 0,
    server.lastError ?? null,
    Date.now(),
  );
}

export async function deleteMcpServer(id: string): Promise<void> {
  const db = await getDb();
  const tools = await db.getAllAsync<{ id: string }>('SELECT id FROM mcp_tools WHERE server_id = ?', id);
  for (const t of tools) await removeMcpToolIndex(t.id);
  await db.runAsync('DELETE FROM mcp_tools WHERE server_id = ?', id);
  await db.runAsync('DELETE FROM mcp_servers WHERE id = ?', id);
}

export async function listMcpTools(serverId?: string): Promise<McpToolEntry[]> {
  const db = await getDb();
  const rows = serverId
    ? await db.getAllAsync<{
        id: string;
        server_id: string;
        name: string;
        raw_name: string;
        description: string;
        schema_json: string;
        enabled: number;
        needs_approval: number;
      }>('SELECT * FROM mcp_tools WHERE server_id = ?', serverId)
    : await db.getAllAsync<{
        id: string;
        server_id: string;
        name: string;
        raw_name: string;
        description: string;
        schema_json: string;
        enabled: number;
        needs_approval: number;
      }>('SELECT t.* FROM mcp_tools t JOIN mcp_servers s ON s.id = t.server_id WHERE s.enabled = 1 AND t.enabled = 1');
  return rows.map(parseTool);
}

export async function replaceMcpTools(
  serverId: string,
  tools: { rawName: string; description: string; inputSchema: McpToolEntry['inputSchema']; needsApproval?: boolean }[],
): Promise<void> {
  const db = await getDb();
  const old = await db.getAllAsync<{ id: string }>('SELECT id FROM mcp_tools WHERE server_id = ?', serverId);
  for (const t of old) await removeMcpToolIndex(t.id);
  await db.runAsync('DELETE FROM mcp_tools WHERE server_id = ?', serverId);
  for (const t of tools) {
    const id = `${serverId}:${t.rawName}`;
    const name = mcpToolName(serverId, t.rawName);
    await db.runAsync(
      `INSERT INTO mcp_tools (id, server_id, name, raw_name, description, schema_json, enabled, needs_approval)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      id,
      serverId,
      name,
      t.rawName,
      t.description,
      JSON.stringify(t.inputSchema),
      t.needsApproval ? 1 : 0,
    );
    void syncMcpToolIndex({
      mcpToolId: id,
      serverId,
      name,
      rawName: t.rawName,
      description: t.description,
      inputSchema: t.inputSchema,
      enabled: true,
      needsApproval: Boolean(t.needsApproval),
    });
  }
}

export async function getMcpToolByName(name: string): Promise<McpToolEntry | null> {
  const db = await getDb();
  const row = await db.getFirstAsync<{
    id: string;
    server_id: string;
    name: string;
    raw_name: string;
    description: string;
    schema_json: string;
    enabled: number;
    needs_approval: number;
  }>('SELECT * FROM mcp_tools WHERE name = ?', name);
  return row ? parseTool(row) : null;
}

export async function setMcpServerError(id: string, err: string | null): Promise<void> {
  const db = await getDb();
  await db.runAsync('UPDATE mcp_servers SET last_error = ? WHERE id = ?', err, id);
}
