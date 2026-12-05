import { openMailDraft, toMailDraftParams } from '@/lib/mail/clients';
import { getTool } from '@/lib/tools/store';
import { sendToolRequest } from '@/lib/tools/send';
import { toolResultCaption, unwrapToolResultBody } from '@/lib/tools/fill';
import { isInteractiveWidget, widgetPendingTitle } from '@/lib/widgets/interactive';
import type { MessageDraftData, WidgetAction, WidgetPayload } from '@/lib/widgets/kinds';

export type WidgetActionResult = { ok: boolean; output: string; error?: string };

export { isInteractiveWidget, widgetPendingTitle } from '@/lib/widgets/interactive';

export async function openMessageDraft(
  data: MessageDraftData,
  opts?: { clientId?: string },
): Promise<{ opened: boolean; clientName?: string; cancelled?: boolean }> {
  return openMailDraft(toMailDraftParams(data), opts);
}

export async function executeWidgetAction(
  widget: WidgetPayload,
  action: WidgetAction,
): Promise<WidgetActionResult> {
  if (widget.kind === 'messageDraft') {
    if (action.action === 'cancel') {
      return { ok: false, output: '', error: 'Cancelled.' };
    }
    if (action.action === 'send') {
      const clientId = typeof action.extra?.mailClientId === 'string' ? action.extra.mailClientId : undefined;
      const result = await openMessageDraft(widget.data, { clientId });
      if (result.cancelled) return { ok: false, output: '', error: 'Cancelled.' };
      if (!result.opened) return { ok: false, output: '', error: 'Could not open a mail app.' };
      const via = result.clientName ? ` (${result.clientName})` : '';
      return { ok: true, output: `Opened mail app with draft: ${widget.data.subject}${via}` };
    }
  }

  if (widget.kind === 'optionList' && action.action === 'select') {
    const value = String(action.extra?.value ?? action.extra?.label ?? '').trim();
    if (!value) return { ok: false, output: '', error: 'Pick or type a value.' };
    const { toolId, param } = widget.data;
    if (toolId && param) {
      const tool = await getTool(toolId);
      if (!tool) return { ok: false, output: '', error: 'Tool not found.' };
      const ran = await sendToolRequest(tool, { [param]: value });
      const body = unwrapToolResultBody(ran.body);
      if (!ran.ok) {
        return { ok: false, output: '', error: body || `Request failed (${ran.status || 'error'}).` };
      }
      return { ok: true, output: body || toolResultCaption(tool) };
    }
    return { ok: true, output: value };
  }

  if (widget.kind === 'questionFlow' && action.action === 'select') {
    const label = String(action.extra?.label ?? action.extra?.optionId ?? '').trim();
    if (!label) return { ok: false, output: '', error: 'Pick an option.' };
    return { ok: true, output: label };
  }

  if (widget.kind === 'plan' && action.action === 'approve') {
    return { ok: true, output: 'Plan approved.' };
  }

  return { ok: false, output: '', error: 'Unsupported action.' };
}
