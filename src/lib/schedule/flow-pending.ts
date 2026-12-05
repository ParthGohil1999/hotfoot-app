import type { FlowDefinition } from '@/lib/flows/schema';
import { fillFlowArgs } from '@/lib/capabilities/router';
import type { JobPendingField, JobPendingInput } from '@/lib/schedule/pending';

export function flowFieldsFromVariables(flow: FlowDefinition, args: Record<string, string>): JobPendingField[] {
  return flow.variables.map((v) => ({
    name: v.name,
    title: v.name.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()),
    description: v.description,
    allowCustom: true,
    options: [],
    required: !v.defaultValue?.trim(),
    multiline: /body|message|prompt|topic|text|instructions/i.test(v.name),
  }));
}

export function missingFlowFields(flow: FlowDefinition, args: Record<string, unknown>): string[] {
  return flow.variables
    .filter((v) => {
      if (v.defaultValue?.trim()) return false;
      const val = args[v.name];
      return val == null || !String(val).trim();
    })
    .map((v) => v.name);
}

export function pendingFromFlow(
  flow: FlowDefinition,
  query: string,
  partial?: Record<string, unknown>,
): JobPendingInput {
  const filled = { ...fillFlowArgs(flow, query), ...partial };
  const partialArgs = Object.fromEntries(
    Object.entries(filled)
      .filter(([, v]) => v != null && String(v).trim())
      .map(([k, v]) => [k, String(v)]),
  );
  return {
    kind: 'flow',
    toolId: flow.id,
    flowId: flow.id,
    toolName: flow.name,
    fields: flowFieldsFromVariables(flow, partialArgs),
    partialArgs,
    hint: `Fill in the values for "${flow.name.replace(/_/g, ' ')}" to finish this schedule run.`,
    actionLabel: 'Run schedule',
  };
}
