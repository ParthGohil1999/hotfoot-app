import { isCustomHttpTool } from '@/lib/tools/select';
import { displayTitle, type DeclarativeTool, type ToolInputField } from '@/lib/tools/types';
import type { WidgetPayload } from '@/lib/widgets/kinds';

export { isCustomHttpTool } from '@/lib/tools/select';

function requestBlob(tool: DeclarativeTool): string {
  return tool.steps.map((s) => Object.values(s.args ?? {}).join(' ')).join(' ');
}

export function interpolatedKeys(tool: DeclarativeTool): Set<string> {
  const keys = new Set<string>();
  for (const m of requestBlob(tool).matchAll(/\{\{\s*(?:input\.)?([a-z0-9_]+)\s*\}\}/gi)) {
    keys.add(m[1]);
  }
  return keys;
}

export function realChoices(field: ToolInputField): string[] {
  const name = field.name.trim().toLowerCase();
  return (field.choices ?? [])
    .map((c) => String(c).trim())
    .filter((c) => c && c.toLowerCase() !== name);
}

export function prettyParam(name: string): string {
  const s = name.trim().replace(/_/g, ' ');
  if (!s) return 'Value';
  return s.replace(/\b\w/g, (c) => c.toUpperCase());
}

/** Ask when this field fills the request, or when it is required. */
export function needsUserValue(field: ToolInputField, tool: DeclarativeTool): boolean {
  return interpolatedKeys(tool).has(field.name);
}

export function inferFieldValue(
  field: ToolInputField,
  query: string,
  args: Record<string, unknown>,
): string | undefined {
  const direct = args[field.name];
  if (direct != null && String(direct).trim() && !/^param_\d+$/i.test(String(direct))) {
    return String(direct).trim();
  }
  try {
    const named = query.match(new RegExp(`\\b${field.name}\\s*[:=]\\s*([^\\s,]+)`, 'i'));
    if (named?.[1]) return named[1];
  } catch {
    /* ignore */
  }
  const choices = realChoices(field);
  if (field.required && !choices.length) {
    return undefined;
  }
  const hit = choices.find((c) => new RegExp(`\\b${escapeRe(c)}\\b`, 'i').test(query));
  if (hit) return hit;
  if (field.name === 'query' || field.name === 'ask' || field.name === 'input' || field.name === 'q') {
    return query.trim();
  }
  return undefined;
}

function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function fillToolArgs(
  tool: DeclarativeTool,
  args: Record<string, unknown>,
  query: string,
): Record<string, unknown> {
  const out: Record<string, unknown> = { ...args };
  for (const f of tool.inputs) {
    const v = inferFieldValue(f, query, out);
    if (v != null) out[f.name] = v;
  }
  return out;
}

export function missingFields(tool: DeclarativeTool, args: Record<string, unknown>): ToolInputField[] {
  if (!isCustomHttpTool(tool)) return [];
  return tool.inputs.filter((f) => {
    if (!f.required) return false;
    const v = args[f.name];
    return v == null || !String(v).trim();
  });
}

export function paramPickWidgets(tool: DeclarativeTool, fields: ToolInputField[]): WidgetPayload[] {
  return fields.map((f) => {
    const choices = realChoices(f);
    return {
      kind: 'optionList' as const,
      id: `param-${tool.id}-${f.name}`,
      data: {
        title: prettyParam(f.name),
        description:
          f.description?.trim() ||
          `This tool needs ${prettyParam(f.name).toLowerCase()}. Pick a choice or type a value.`,
        options: choices.map((c, i) => ({ id: `${f.name}-${i}`, label: c, value: c })),
        allowCustom: true,
        param: f.name,
        toolId: tool.id,
      },
    };
  });
}

export function toolResultCaption(tool: Pick<DeclarativeTool, 'name' | 'id'>): string {
  return `Here’s what ${displayTitle(tool)} returned.`;
}

/** Unwrap runner output (`{status, body}`) or plain HTTP text. */
export function unwrapToolResultBody(output: string): string {
  const raw = (output ?? '').trim();
  if (!raw) return '';
  try {
    const outer = JSON.parse(raw) as unknown;
    if (outer && typeof outer === 'object' && !Array.isArray(outer)) {
      const o = outer as Record<string, unknown>;
      if (typeof o.body === 'string' && o.body.trim()) return o.body.trim();
      if (typeof o.text === 'string' && o.text.trim()) return o.text.trim();
    }
  } catch {
    /* plain body */
  }
  return raw;
}

function parseJsonValue(raw: string): unknown {
  const t = raw.trim();
  if (!t) return null;
  try {
    return JSON.parse(t) as unknown;
  } catch {
    return null;
  }
}

function objectRows(value: unknown): Record<string, unknown>[] | null {
  if (Array.isArray(value)) {
    const rows = value.filter((row) => row && typeof row === 'object' && !Array.isArray(row)) as Record<
      string,
      unknown
    >[];
    return rows.length ? rows : null;
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    return [value as Record<string, unknown>];
  }
  return null;
}

export function parseJsonTableRows(body: string): Record<string, unknown>[] | null {
  const raw = unwrapToolResultBody(body);
  if (!raw) return null;
  let value = parseJsonValue(raw);
  if (value == null) return null;
  let rows = objectRows(value);
  if (rows) return rows;
  if (typeof value === 'string') {
    value = parseJsonValue(value);
    rows = objectRows(value);
    if (rows) return rows;
  }
  return null;
}

/** Flatten nested JSON cells so tables never show `[object Object]`. */
export function formatCellValue(v: unknown): string | number {
  if (v == null) return '';
  if (typeof v === 'boolean') return v ? 'Yes' : 'No';
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') return v.slice(0, 120);
  if (Array.isArray(v)) {
    return v
      .map((x) => formatCellValue(x))
      .filter((x) => x !== '')
      .join(', ')
      .slice(0, 120);
  }
  if (typeof v === 'object') {
    try {
      return JSON.stringify(v).slice(0, 120);
    } catch {
      return '';
    }
  }
  return String(v).slice(0, 120);
}

function tableWidget(tool: DeclarativeTool, rows: Record<string, unknown>[], id: string): WidgetPayload {
  const first = rows[0] ?? {};
  const prefer = ['id', 'title', 'name', 'completed', 'status', 'email', 'username', 'city', 'userId'];
  const keys = [
    ...prefer.filter((k) => k in first),
    ...Object.keys(first).filter((k) => !prefer.includes(k)),
  ].slice(0, 5);
  const cols = keys.length ? keys : Object.keys(first).slice(0, 5);
  return {
    kind: 'dataTable',
    id: `${id}-table`,
    data: {
      title: displayTitle(tool),
      columns: cols.map((k) => ({ key: k, label: prettyParam(k) })),
      data: rows.slice(0, 48).map((row, i) => {
        const rec: Record<string, string | number> = { id: String(row.id ?? i + 1) };
        for (const k of cols) {
          rec[k] = formatCellValue(row[k]);
        }
        return rec;
      }),
    },
  };
}

export function resultWidgetsForBody(tool: DeclarativeTool, body: string): WidgetPayload[] {
  const id = `res-${tool.id}`;
  const raw = unwrapToolResultBody(body);
  if (!raw) {
    return [{ kind: 'codeBlock', id, data: { language: 'text', code: '(empty)' } }];
  }
  const rows = parseJsonTableRows(body);
  if (rows?.length) return [tableWidget(tool, rows, id)];
  return [{ kind: 'codeBlock', id, data: { language: 'text', code: raw.slice(0, 8000) } }];
}

export function isJsonToolResult(body: string): boolean {
  return Boolean(parseJsonTableRows(body)?.length);
}
