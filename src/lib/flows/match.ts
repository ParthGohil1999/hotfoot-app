import type { FlowDefinition } from '@/lib/flows/schema';
import { scoreFlowLike } from '@/lib/capabilities/score';

export function scoreFlow(flow: FlowDefinition, text: string): number {
  return scoreFlowLike(flow.name, flow.description, flow.variables, flow.examples, text);
}
