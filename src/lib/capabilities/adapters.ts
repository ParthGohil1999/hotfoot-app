import type { FlowDefinition } from '@/lib/flows/schema';
import type { CatalogSkill } from '@/lib/skills/catalog';
import type { McpToolEntry } from '@/lib/mcp/types';
import type { DeclarativeTool } from '@/lib/tools/types';

import type { CapabilityBlock, CapabilityDefinition, CapabilityKind } from '@/lib/capabilities/schema';

export function toolStepToBlock(step: DeclarativeTool['steps'][0], id: string): CapabilityBlock {
  return {
    id,
    kind: step.action,
    config: { ...step.args },
    if: step.if,
  };
}

export function blockToToolStep(block: CapabilityBlock): DeclarativeTool['steps'][0] {
  const args: Record<string, string> = {};
  for (const [k, v] of Object.entries(block.config)) {
    args[k] = v.replace(/\$\{([^}]+)\}/g, (_, key: string) => `{{input.${key.trim()}}}`);
  }
  return {
    action: block.kind as DeclarativeTool['steps'][0]['action'],
    args,
    if: block.if,
  };
}

export function toolToCapability(tool: DeclarativeTool): CapabilityDefinition {
  return {
    id: tool.id,
    name: tool.name,
    description: tool.description,
    enabled: tool.enabled !== false && !tool.archived,
    kind: tool.builtin ? 'recipe' : 'recipe',
    variables: tool.inputs.map((i) => ({
      name: i.name,
      description: i.description,
      defaultValue: '',
    })),
    blocks: tool.steps.map((s, i) => toolStepToBlock(s, `b-${i}`)),
    examples: [],
    domainAllowlist: tool.domainAllowlist,
    needsNetwork: tool.needsNetwork,
    updatedAt: tool.createdAt,
  };
}

export function capabilityToTool(cap: CapabilityDefinition): DeclarativeTool {
  return {
    id: cap.id,
    name: cap.name,
    description: cap.description,
    enabled: cap.enabled,
    builtin: false,
    needsNetwork: cap.needsNetwork ?? cap.blocks.some((b) => ['http', 'web_search'].includes(b.kind)),
    inputs: cap.variables.map((v) => ({
      name: v.name,
      type: 'string' as const,
      description: v.description ?? '',
      required: true,
    })),
    steps: cap.blocks.slice(0, 8).map(blockToToolStep),
    domainAllowlist: cap.domainAllowlist ?? [],
    createdAt: cap.updatedAt ?? Date.now(),
  };
}

export function flowToCapability(flow: FlowDefinition): CapabilityDefinition {
  return {
    id: flow.id,
    name: flow.name,
    description: flow.description,
    enabled: flow.enabled,
    kind: 'flow',
    variables: flow.variables,
    blocks: flow.blocks.map((b) => ({ id: b.id, kind: b.kind, config: { ...b.config } })),
    examples: flow.examples ?? [],
    updatedAt: flow.updatedAt,
    cloudId: flow.cloudId,
    needsNetwork: flow.blocks.some((b) => ['http', 'web_search', 'scrape'].includes(b.kind)),
  };
}

export function capabilityToFlow(cap: CapabilityDefinition): FlowDefinition {
  return {
    id: cap.id,
    name: cap.name,
    description: cap.description,
    enabled: cap.enabled,
    variables: cap.variables,
    blocks: cap.blocks.map((b) => ({
      id: b.id,
      kind: b.kind as FlowDefinition['blocks'][0]['kind'],
      config: { ...b.config },
    })),
    examples: cap.examples,
    updatedAt: cap.updatedAt,
    cloudId: cap.cloudId,
  };
}

export function mcpToCapability(m: McpToolEntry): CapabilityDefinition {
  return {
    id: m.mcpToolId,
    name: m.name,
    description: m.description,
    enabled: m.enabled,
    kind: 'mcp',
    variables: Object.keys(m.inputSchema.properties ?? {}).map((name) => ({
      name,
      description: m.inputSchema.properties?.[name]?.description ?? '',
    })),
    blocks: [],
    examples: [],
    needsNetwork: true,
  };
}

export function toCatalogSkill(cap: CapabilityDefinition): CatalogSkill {
  if (cap.kind === 'flow') {
    return {
      source: 'flow',
      id: cap.id,
      name: cap.name,
      description: cap.description,
      enabled: cap.enabled && Boolean(cap.name.trim()),
      needsNetwork: cap.needsNetwork,
      catalogKey: `flow:${cap.id}`,
    };
  }
  if (cap.kind === 'mcp') {
    return {
      source: 'mcp',
      id: cap.id,
      name: cap.name,
      description: cap.description,
      enabled: cap.enabled,
      needsNetwork: true,
      catalogKey: `mcp:${cap.id}`,
    };
  }
  return {
    source: 'recipe',
    id: cap.id,
    name: cap.name,
    description: cap.description,
    enabled: cap.enabled,
    needsNetwork: cap.needsNetwork,
    catalogKey: `recipe:${cap.id}`,
  };
}

export function kindFromBlockCount(blocks: number): CapabilityKind {
  return blocks >= 4 ? 'flow' : 'recipe';
}
