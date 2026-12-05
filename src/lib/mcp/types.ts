export type McpTransport = 'sse' | 'streamable';

export type McpServer = {
  id: string;
  name: string;
  url: string;
  transport: McpTransport;
  headersJson: string;
  enabled: boolean;
  lastError: string | null;
  createdAt: number;
};

export type McpToolEntry = {
  mcpToolId: string;
  serverId: string;
  name: string;
  description: string;
  inputSchema: {
    type: 'object' | 'dict';
    properties: Record<string, { type: string; description: string }>;
    required: string[];
  };
  enabled: boolean;
  needsApproval: boolean;
  rawName: string;
};

export function mcpToolName(serverId: string, rawName: string): string {
  const safe = rawName.replace(/[^a-zA-Z0-9_]/g, '_').slice(0, 40);
  return `mcp_${serverId.slice(0, 8)}_${safe}`.slice(0, 64);
}
