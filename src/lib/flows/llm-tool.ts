import { toolSchemaType } from '@/lib/models/capabilities';
import type { FlowDefinition } from '@/lib/flows/schema';

export function flowToLlmTool(flow: FlowDefinition, slug?: string) {
  const properties: Record<string, { type: string; description: string }> = {};
  const required: string[] = [];
  for (const v of flow.variables) {
    if (!v.name.trim()) continue;
    properties[v.name] = {
      type: 'string',
      description: v.description || v.name,
    };
    if (!v.defaultValue) required.push(v.name);
  }
  if (!Object.keys(properties).length) {
    properties.input = { type: 'string', description: 'Optional context for this flow' };
  }
  return {
    name: flow.name,
    description: flow.description,
    parameters: {
      type: toolSchemaType(slug ?? 'hammer') as 'object' | 'dict',
      properties,
      required,
    },
  };
}
