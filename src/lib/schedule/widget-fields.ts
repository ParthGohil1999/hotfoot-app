import type { JobPendingField } from '@/lib/schedule/pending';
import type { WidgetAction, WidgetPayload } from '@/lib/widgets/kinds';

/** Derive editable form fields from any interactive widget. */
export function fieldsFromWidget(widget: WidgetPayload): {
  fields: JobPendingField[];
  partialArgs: Record<string, string>;
} {
  switch (widget.kind) {
    case 'messageDraft':
      return {
        fields: [
          {
            name: 'to',
            title: 'To',
            description: 'Optional — leave blank to open a draft without a recipient',
            allowCustom: true,
            options: [],
            required: false,
          },
          {
            name: 'subject',
            title: 'Subject',
            allowCustom: true,
            options: [],
            required: true,
          },
          {
            name: 'body',
            title: 'Message',
            allowCustom: true,
            options: [],
            required: true,
            multiline: true,
          },
        ],
        partialArgs: {
          to: widget.data.to.join(', '),
          subject: widget.data.subject,
          body: widget.data.body,
        },
      };
    case 'optionList': {
      const name = widget.data.param ?? 'choice';
      return {
        fields: [
          {
            name,
            title: widget.data.title,
            description: widget.data.description,
            allowCustom: widget.data.allowCustom ?? true,
            options: widget.data.options.map((o) => ({ label: o.label, value: o.value ?? o.label })),
            required: true,
          },
        ],
        partialArgs: widget.data.choice ? { [name]: widget.data.choice } : {},
      };
    }
    case 'questionFlow':
      return {
        fields: [
          {
            name: 'choice',
            title: widget.data.title,
            description: widget.data.description,
            allowCustom: false,
            options: widget.data.options.map((o) => ({
              label: o.label,
              value: o.value ?? o.id ?? o.label,
            })),
            required: true,
          },
        ],
        partialArgs: {},
      };
    case 'plan':
      return { fields: [], partialArgs: {} };
    default:
      return { fields: [], partialArgs: {} };
  }
}

export function applyFieldValuesToWidget(
  widget: WidgetPayload,
  values: Record<string, string>,
): WidgetPayload {
  switch (widget.kind) {
    case 'messageDraft': {
      const toRaw = values.to?.trim();
      const to = toRaw
        ? toRaw
            .split(/[,;]+/)
            .map((s) => s.trim())
            .filter(Boolean)
        : widget.data.to;
      return {
        ...widget,
        data: {
          ...widget.data,
          to,
          subject: values.subject?.trim() || widget.data.subject,
          body: values.body?.trim() || widget.data.body,
        },
      };
    }
    case 'optionList': {
      const name = widget.data.param ?? 'choice';
      const choice = values[name]?.trim() ?? values.choice?.trim() ?? widget.data.choice;
      return { ...widget, data: { ...widget.data, choice } };
    }
    case 'questionFlow': {
      const pick = values.choice?.trim();
      if (!pick) return widget;
      const opt = widget.data.options.find(
        (o) => o.label === pick || o.id === pick || o.value === pick,
      );
      return {
        ...widget,
        data: {
          ...widget.data,
          choice: {
            title: opt?.label ?? pick,
            summary: [{ label: widget.data.title, value: pick }],
          },
        },
      };
    }
    default:
      return widget;
  }
}

export function widgetActionFromFieldValues(
  widget: WidgetPayload,
  values: Record<string, string>,
): WidgetAction | null {
  const updated = applyFieldValuesToWidget(widget, values);
  switch (updated.kind) {
    case 'messageDraft':
      return { kind: 'messageDraft', id: updated.id, action: 'send' };
    case 'optionList': {
      const name = updated.data.param ?? 'choice';
      const value = values[name]?.trim() ?? values.choice?.trim() ?? updated.data.choice ?? '';
      if (!value) return null;
      return {
        kind: 'optionList',
        id: updated.id,
        action: 'select',
        extra: { label: value, value },
      };
    }
    case 'questionFlow': {
      const value = values.choice?.trim();
      if (!value) return null;
      return {
        kind: 'questionFlow',
        id: updated.id,
        action: 'select',
        extra: { label: value, optionId: value },
      };
    }
    default:
      return null;
  }
}

export function widgetActionLabel(widget: WidgetPayload): string {
  switch (widget.kind) {
    case 'messageDraft':
      return 'Continue';
    case 'optionList':
      return 'Continue';
    case 'questionFlow':
      return 'Continue';
    case 'plan':
      return 'Approve';
    default:
      return 'Continue';
  }
}
