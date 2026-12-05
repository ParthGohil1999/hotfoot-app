import type { WidgetKind, WidgetPayload } from '@/lib/widgets/kinds';

const KINDS: WidgetKind[] = [
  'weather',
  'geoMap',
  'itemCarousel',
  'dataTable',
  'citation',
  'linkPreview',
  'plan',
  'questionFlow',
  'codeBlock',
  'terminal',
  'messageDraft',
  'stats',
  'optionList',
];

function isObj(v: unknown): v is Record<string, unknown> {
  return Boolean(v) && typeof v === 'object' && !Array.isArray(v);
}

export function isWidgetPayload(v: unknown): v is WidgetPayload {
  if (!isObj(v)) return false;
  if (typeof v.id !== 'string' || !v.id) return false;
  if (typeof v.kind !== 'string' || !KINDS.includes(v.kind as WidgetKind)) return false;
  if (!isObj(v.data)) return false;
  const d = v.data;
  switch (v.kind as WidgetKind) {
    case 'weather':
      return (
        isObj(d.location) &&
        typeof d.location.name === 'string' &&
        d.location.name.length > 0 &&
        d.location.name.length < 80 &&
        !/[{"]/.test(d.location.name) &&
        isObj(d.current) &&
        typeof d.current.temperature === 'number'
      );
    case 'geoMap':
      return Array.isArray(d.markers) && d.markers.length > 0;
    case 'itemCarousel':
      return Array.isArray(d.items) && d.items.length > 0;
    case 'dataTable':
      return Array.isArray(d.columns) && Array.isArray(d.data) && d.data.length > 0;
    case 'citation':
      return Array.isArray(d.items) && d.items.length > 0;
    case 'linkPreview':
      return typeof d.href === 'string' && d.href.startsWith('http');
    case 'plan':
      return typeof d.title === 'string' && Array.isArray(d.todos);
    case 'questionFlow':
      return typeof d.title === 'string' && (Array.isArray(d.options) || isObj(d.choice));
    case 'codeBlock':
      return typeof d.code === 'string' && d.code.trim().length > 0;
    case 'terminal':
      return typeof d.command === 'string' && d.command.trim().length > 0;
    case 'messageDraft':
      return typeof d.subject === 'string' && typeof d.body === 'string';
    case 'stats':
      return typeof d.label === 'string' && typeof d.value === 'string';
    case 'optionList':
      return typeof d.title === 'string' && Array.isArray(d.options);
    default:
      return false;
  }
}

export function parseWidgets(raw: unknown): WidgetPayload[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(isWidgetPayload);
}
