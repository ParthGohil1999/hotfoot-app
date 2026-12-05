import type { DeclarativeTool } from '@/lib/tools/types';
import { fillToolArgs, missingFields, paramPickWidgets } from '@/lib/tools/fill';
import { fieldsFromWidget } from '@/lib/schedule/widget-fields';
import { isInteractiveWidget, widgetPendingTitle } from '@/lib/widgets/interactive';
import type { WidgetPayload } from '@/lib/widgets/kinds';

export type JobPendingField = {
  name: string;
  title: string;
  description?: string;
  allowCustom: boolean;
  options: { label: string; value: string }[];
  required?: boolean;
  multiline?: boolean;
};

export type JobPendingInput = {
  kind: 'tool' | 'widget' | 'flow';
  toolId: string;
  toolName: string;
  fields: JobPendingField[];
  partialArgs: Record<string, string>;
  widget?: WidgetPayload;
  flowId?: string;
  hint?: string;
  actionLabel?: string;
};

export function pendingFromTool(def: DeclarativeTool, args: Record<string, unknown>, query: string): JobPendingInput {
  const filled = fillToolArgs(def, args, query);
  const missing = missingFields(def, filled);
  const widgets = paramPickWidgets(def, missing);
  return {
    kind: 'tool',
    toolId: def.id,
    toolName: def.name,
    fields: widgets
      .filter((w): w is Extract<WidgetPayload, { kind: 'optionList' }> => w.kind === 'optionList')
      .map((w) => ({
        name: w.data.param ?? w.data.title,
        title: w.data.title,
        description: w.data.description,
        allowCustom: w.data.allowCustom ?? true,
        options: w.data.options.map((o) => ({ label: o.label, value: o.value ?? o.label })),
      })),
    partialArgs: Object.fromEntries(
      Object.entries(filled)
        .filter(([, v]) => v != null && String(v).trim())
        .map(([k, v]) => [k, String(v)]),
    ),
    hint: `${def.name.replace(/_/g, ' ')} needs input before this schedule can finish.`,
    actionLabel: 'Continue',
  };
}

export function pendingFromWidget(widget: WidgetPayload): JobPendingInput | undefined {
  if (!isInteractiveWidget(widget)) return undefined;
  const { fields, partialArgs } = fieldsFromWidget(widget);
  return {
    kind: 'widget',
    toolId: widget.kind === 'optionList' ? (widget.data.toolId ?? '') : '',
    toolName: widgetPendingTitle(widget),
    widget,
    fields,
    partialArgs,
    actionLabel: fields.length ? 'Continue' : undefined,
    hint:
      fields.length > 0
        ? `Fill in the ${fields.length === 1 ? 'field' : 'fields'} below to complete this schedule run.`
        : 'Finish the step below to complete this schedule run.',
  };
}

export function pendingFromWidgets(collected: WidgetPayload[]): JobPendingInput | undefined {
  for (const w of collected) {
    const p = pendingFromWidget(w);
    if (p) return p;
  }
  return undefined;
}

export function normalizeJobPendingInput(raw: JobPendingInput): JobPendingInput {
  if (raw.kind === 'widget' && raw.widget && !raw.fields.length) {
    const { fields, partialArgs } = fieldsFromWidget(raw.widget);
    return {
      ...raw,
      fields,
      partialArgs: { ...partialArgs, ...raw.partialArgs },
      actionLabel: fields.length ? 'Continue' : raw.actionLabel,
      hint:
        fields.length > 0
          ? `Fill in the ${fields.length === 1 ? 'field' : 'fields'} below to complete this schedule run.`
          : raw.hint,
    };
  }
  return raw;
}

export function parseJobPendingInput(raw: string | null | undefined): JobPendingInput | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as JobPendingInput;
    if (!parsed.kind) {
      parsed.kind = parsed.flowId ? 'flow' : parsed.widget ? 'widget' : 'tool';
    }
    return normalizeJobPendingInput(parsed);
  } catch {
    return null;
  }
}
