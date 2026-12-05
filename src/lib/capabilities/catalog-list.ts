import { flowToCapability, mcpToCapability, toolToCapability } from '@/lib/capabilities/adapters';
import type { CapabilityDefinition } from '@/lib/capabilities/schema';
import { listFlows } from '@/lib/flows/store';
import { listMcpTools } from '@/lib/mcp/store';
import { listTools } from '@/lib/tools/store';
import { isHiddenCatalogTool } from '@/lib/tools/types';

export async function listCatalogCapabilities(): Promise<CapabilityDefinition[]> {
  const recipes = (await listTools().catch(() => [])).filter((t) => !isHiddenCatalogTool(t) && t.enabled !== false);
  const flows = (await listFlows().catch(() => [])).filter((f) => f.enabled && f.name.trim());
  const mcp = (await listMcpTools().catch(() => [])).filter((m) => m.enabled);
  return [
    ...recipes.map(toolToCapability),
    ...flows.map(flowToCapability),
    ...mcp.map(mcpToCapability),
  ];
}
