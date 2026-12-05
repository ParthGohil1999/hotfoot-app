/** Unified capability schema — recipes, flows, and MCP share one shape. */

import type { FlowBlockKind, FlowDefinition, FlowExample, FlowVariable } from '@/lib/flows/schema';
import type { ToolAction, ToolStep } from '@/lib/tools/types';

export type CapabilityKind = 'recipe' | 'flow' | 'mcp';

export type BlockKind = ToolAction | FlowBlockKind | 'json_pick' | 'condition' | 'delay' | 'approval' | 'call_capability';

export type CapabilityVariable = FlowVariable;

export type CapabilityExample = FlowExample;

export type CapabilityBlock = {
  id: string;
  kind: BlockKind;
  config: Record<string, string>;
  if?: { left: string; op: 'equals' | 'contains' | 'exists'; right?: string };
};

export type CapabilityDefinition = {
  id: string;
  name: string;
  description: string;
  enabled: boolean;
  kind: CapabilityKind;
  variables: CapabilityVariable[];
  blocks: CapabilityBlock[];
  examples: CapabilityExample[];
  triggers?: string[];
  domainAllowlist?: string[];
  needsNetwork?: boolean;
  updatedAt?: number;
  cloudId?: string | null;
};

export const MAX_RECIPE_BLOCKS = 8;
export const MAX_FLOW_BLOCKS = 16;

export function emptyCapability(kind: CapabilityKind = 'recipe'): CapabilityDefinition {
  return {
    id: kind === 'flow' ? `flow-${Date.now()}` : `tool-${Date.now()}`,
    name: '',
    description: '',
    enabled: true,
    kind,
    variables: [],
    blocks: [],
    examples: [],
    updatedAt: Date.now(),
    cloudId: null,
  };
}

export function interpolateCapability(template: string, vars: Record<string, string>): string {
  return template.replace(/\$\{([^}]+)\}/g, (_, key: string) => {
    const k = String(key).trim();
    return vars[k] ?? '';
  });
}
