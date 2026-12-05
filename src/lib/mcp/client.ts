import { listMcpServers, replaceMcpTools, setMcpServerError } from '@/lib/mcp/store';
import type { McpServer, McpToolEntry } from '@/lib/mcp/types';

type JsonRpcReq = { jsonrpc: '2.0'; id: number; method: string; params?: unknown };
type JsonRpcRes = { jsonrpc: '2.0'; id: number; result?: unknown; error?: { message: string } };

function parseHeaders(json: string): Record<string, string> {
  try {
    const o = JSON.parse(json) as Record<string, unknown>;
    const out: Record<string, string> = { 'Content-Type': 'application/json' };
    for (const [k, v] of Object.entries(o)) {
      if (typeof v === 'string') out[k] = v;
    }
    return out;
  } catch {
    return { 'Content-Type': 'application/json' };
  }
}

async function jsonRpc(server: McpServer, method: string, params?: unknown): Promise<unknown> {
  const headers = parseHeaders(server.headersJson);
  const body: JsonRpcReq = { jsonrpc: '2.0', id: Date.now(), method, params };
  const res = await fetch(server.url, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`MCP HTTP ${res.status}: ${text.slice(0, 200)}`);
  let parsed: JsonRpcRes;
  try {
    parsed = JSON.parse(text) as JsonRpcRes;
  } catch {
    throw new Error('Invalid MCP JSON response');
  }
  if (parsed.error) throw new Error(parsed.error.message || 'MCP error');
  return parsed.result;
}

function schemaFromTool(raw: Record<string, unknown>): McpToolEntry['inputSchema'] {
  const schema = (raw.inputSchema ?? raw.parameters ?? {}) as Record<string, unknown>;
  const props = (schema.properties ?? {}) as Record<string, { type?: string; description?: string }>;
  const properties: Record<string, { type: string; description: string }> = {};
  for (const [k, v] of Object.entries(props)) {
    properties[k] = { type: v.type ?? 'string', description: v.description ?? k };
  }
  const required = Array.isArray(schema.required) ? (schema.required as string[]) : [];
  return { type: 'object', properties, required };
}

export async function refreshMcpServerTools(serverId: string): Promise<McpToolEntry[]> {
  const servers = await listMcpServers();
  const server = servers.find((s) => s.id === serverId);
  if (!server) throw new Error('MCP server not found');
  try {
    const result = (await jsonRpc(server, 'tools/list')) as { tools?: Record<string, unknown>[] };
    const tools = (result?.tools ?? []).map((t) => {
      const rawName = String(t.name ?? 'tool');
      const desc = String(t.description ?? rawName);
      const destructive = /\b(delete|remove|send|post|write|update|purchase|pay)\b/i.test(`${rawName} ${desc}`);
      return {
        rawName,
        description: desc,
        inputSchema: schemaFromTool(t),
        needsApproval: destructive,
      };
    });
    await replaceMcpTools(serverId, tools);
    await setMcpServerError(serverId, null);
    const { listMcpTools } = await import('@/lib/mcp/store');
    return listMcpTools(serverId);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    await setMcpServerError(serverId, msg);
    throw e;
  }
}

export async function callMcpTool(
  tool: McpToolEntry,
  args: Record<string, unknown>,
): Promise<string> {
  const servers = await listMcpServers();
  const server = servers.find((s) => s.id === tool.serverId);
  if (!server?.enabled) throw new Error('MCP server disabled');
  const result = await jsonRpc(server, 'tools/call', { name: tool.rawName, arguments: args });
  if (typeof result === 'string') return result;
  if (result && typeof result === 'object') {
    const r = result as { content?: { type: string; text?: string }[] };
    const texts = (r.content ?? []).filter((c) => c.type === 'text' && c.text).map((c) => c.text!);
    if (texts.length) return texts.join('\n');
    return JSON.stringify(result);
  }
  return String(result ?? '');
}

export async function testMcpConnection(server: McpServer): Promise<boolean> {
  await jsonRpc(server, 'initialize', {
    protocolVersion: '2024-11-05',
    capabilities: {},
    clientInfo: { name: 'wingman', version: '1.0.0' },
  });
  return true;
}
