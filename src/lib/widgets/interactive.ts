import type { WidgetPayload } from '@/lib/widgets/kinds';

/** Widget kinds that need a human tap or value before a schedule can finish. */
const INTERACTIVE_WIDGET_KINDS = new Set<WidgetPayload['kind']>([
  'optionList',
  'messageDraft',
  'questionFlow',
  'plan',
]);

export function isInteractiveWidget(widget: WidgetPayload): boolean {
  return INTERACTIVE_WIDGET_KINDS.has(widget.kind);
}

export function widgetPendingTitle(widget: WidgetPayload): string {
  switch (widget.kind) {
    case 'optionList':
      return widget.data.title;
    case 'messageDraft':
      return widget.data.subject || 'Message draft';
    case 'questionFlow':
      return widget.data.title;
    case 'plan':
      return widget.data.title;
    default:
      return 'Continue';
  }
}
