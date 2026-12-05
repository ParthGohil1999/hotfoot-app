import {
  applyFieldValuesToWidget,
  widgetActionFromFieldValues,
} from '@/lib/schedule/widget-fields';
import { executeWidgetAction } from '@/lib/widgets/actions';
import type { WidgetAction } from '@/lib/widgets/kinds';
import { getTool } from '@/lib/tools/store';
import { sendToolRequest } from '@/lib/tools/send';
import { toolResultCaption, unwrapToolResultBody } from '@/lib/tools/fill';
import type { JobPendingInput } from '@/lib/schedule/pending';
import { listFlows } from '@/lib/flows/store';
import { runFlow } from '@/lib/flows/run';

export type JobResumeInput =
  | { type: 'fields'; values: Record<string, string> }
  | { type: 'widget'; action: WidgetAction };

export async function resumePendingInput(
  pending: JobPendingInput,
  input: JobResumeInput,
): Promise<{ ok: boolean; output: string; error?: string }> {
  if (pending.kind === 'widget' && pending.widget) {
    if (input.type === 'fields') {
      const action = widgetActionFromFieldValues(pending.widget, input.values);
      if (!action) {
        return { ok: false, output: '', error: 'Fill in the required fields.' };
      }
      const widget = applyFieldValuesToWidget(pending.widget, input.values);
      return executeWidgetAction(widget, action);
    }
    if (input.type === 'widget') {
      return executeWidgetAction(pending.widget, input.action);
    }
    return { ok: false, output: '', error: 'Fill in the required fields.' };
  }

  if (input.type !== 'fields') {
    return { ok: false, output: '', error: 'Fill in the required fields.' };
  }

  if (pending.kind === 'flow' && pending.flowId) {
    const flow = (await listFlows()).find((f) => f.id === pending.flowId);
    if (!flow) return { ok: false, output: '', error: 'Flow not found.' };
    const args = { ...pending.partialArgs, ...input.values };
    const out = await runFlow(flow, args);
    return out.ok
      ? { ok: true, output: out.output || 'Flow finished.' }
      : { ok: false, output: '', error: out.output || 'Flow failed.' };
  }

  const tool = await getTool(pending.toolId);
  if (!tool) return { ok: false, output: '', error: 'Tool not found.' };
  const args = { ...pending.partialArgs, ...input.values };
  const ran = await sendToolRequest(tool, args);
  const body = unwrapToolResultBody(ran.body);
  const output = ran.ok ? body || toolResultCaption(tool) : `Request failed (${ran.status || 'error'}).`;
  return ran.ok ? { ok: true, output } : { ok: false, output: '', error: output };
}
