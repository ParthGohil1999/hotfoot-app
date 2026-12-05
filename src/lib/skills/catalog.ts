import { flowToCapability, mcpToCapability, toCatalogSkill, toolToCapability } from '@/lib/capabilities/adapters';
import { flowToLlmTool } from '@/lib/flows/llm-tool';
import type { FlowDefinition } from '@/lib/flows/schema';
import { listFlows } from '@/lib/flows/store';
import { listMcpTools } from '@/lib/mcp/store';
import type { McpToolEntry } from '@/lib/mcp/types';
import { listTools } from '@/lib/tools/store';
import type { DeclarativeTool } from '@/lib/tools/types';
import { isHiddenCatalogTool } from '@/lib/tools/types';

export type SkillSource = 'builtin' | 'recipe' | 'flow' | 'mcp';

export type CatalogSkill = {
  source: SkillSource;
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  needsApproval?: boolean;
  needsNetwork?: boolean;
  /** Unique id for vector index / tool picker */
  catalogKey: string;
};

export type ResolvedSkill =
  | { source: 'recipe' | 'builtin'; tool: DeclarativeTool }
  | { source: 'flow'; flow: FlowDefinition }
  | { source: 'mcp'; mcp: McpToolEntry };

export { toCatalogSkill };

export async function listCatalogSkills(): Promise<CatalogSkill[]> {
  const recipes = (await listTools().catch(() => [])).filter((t) => !isHiddenCatalogTool(t));
  const flows = await listFlows().catch(() => [] as FlowDefinition[]);
  const mcp = await listMcpTools().catch(() => [] as McpToolEntry[]);
  return [
    ...recipes.map((t) => {
      const skill = toCatalogSkill(toolToCapability(t));
      return t.builtin ? ({ ...skill, source: 'builtin' as const } as CatalogSkill) : skill;
    }),
    ...flows.map((f) => toCatalogSkill(flowToCapability(f))),
    ...mcp.map((m) => toCatalogSkill(mcpToCapability(m))),
  ].filter((s) => s.enabled && s.name.trim());
}

export async function resolveSkillByName(name: string): Promise<ResolvedSkill | null> {
  const recipes = await listTools().catch(() => []);
  const tool = recipes.find((t) => t.name === name);
  if (tool) return { source: tool.builtin ? 'builtin' : 'recipe', tool };

  const flows = await listFlows().catch(() => [] as FlowDefinition[]);
  const flow = flows.find((f) => f.name === name);
  if (flow) return { source: 'flow', flow };

  const mcp = await listMcpTools().catch(() => [] as McpToolEntry[]);
  const hit = mcp.find((m) => m.name === name);
  if (hit) return { source: 'mcp', mcp: hit };

  return null;
}

export function catalogSkillText(skill: CatalogSkill): string {
  return `${skill.name.replace(/_/g, ' ')}\n${skill.description}`;
}

/** Build LLM tool defs from enabled catalog subset */
export async function catalogToLlmTools(
  skills: CatalogSkill[],
  slug?: string,
): Promise<{ name: string; description: string; parameters: { type: 'object' | 'dict'; properties: Record<string, { type: string; description: string }>; required: string[] } }[]> {
  const recipes = await listTools().catch(() => []);
  const flows = await listFlows().catch(() => [] as FlowDefinition[]);
  const mcp = await listMcpTools().catch(() => [] as McpToolEntry[]);
  const out: ReturnType<typeof flowToLlmTool>[] = [];
  for (const s of skills) {
    if (s.source === 'flow') {
      const f = flows.find((x) => x.id === s.id);
      if (f) out.push(flowToLlmTool(f, slug));
      continue;
    }
    if (s.source === 'mcp') {
      const m = mcp.find((x) => x.mcpToolId === s.id);
      if (m) {
        out.push({
          name: m.name,
          description: m.description,
          parameters: m.inputSchema,
        });
      }
      continue;
    }
    const t = recipes.find((x) => x.id === s.id);
    if (t) {
      const { toLlmTool } = await import('@/lib/tools/types');
      out.push(toLlmTool(t, slug));
    }
  }
  return out;
}
