import type { DeclarativeTool } from '@/lib/tools/types';
import { snakeName } from '@/lib/tools/types';

export type ParsedToolCall = { name: string; arguments: Record<string, unknown> };

/** Qwen3 / tiny models often wrap a JSON blob in `<tool_call>` instead of Hammer `[{name, arguments}]`. */
export function hasToolCallMarkup(text: string): boolean {
  return /<tool_call\b/i.test(text ?? '') || /<\/tool_call>/i.test(text ?? '');
}

export function stripToolCallMarkup(text: string): string {
  return (text ?? '')
    .replace(/<tool_call\b[^>]*>[\s\S]*?<\/tool_call>/gi, ' ')
    .replace(/<tool_call\b[^>]*>[\s\S]*$/gi, ' ')
    .replace(/<\/tool_call>/gi, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

function tryJson(raw: string): unknown {
  const t = raw.trim();
  if (!t) return null;
  try {
    return JSON.parse(t);
  } catch {
    /* fall through */
  }
  try {
    return JSON.parse(t.replace(/\\"/g, '"'));
  } catch {
    return null;
  }
}

export type ToolCallTarget = Pick<DeclarativeTool, 'name' | 'inputs'>;

function matchTool(name: string, tools: ToolCallTarget[]): ToolCallTarget | undefined {
  const n = snakeName(name);
  if (!n) return undefined;
  const normalized = name.trim().toLowerCase();
  return (
    tools.find((t) => t.name === n || t.name === name) ??
    tools.find((t) => snakeName(t.name) === n) ??
    tools.find((t) => normalized.includes(t.name.replace(/_/g, ' ').toLowerCase())) ??
    tools.find((t) => t.name.includes(n) || n.includes(t.name))
  );
}

function asArgs(raw: unknown, tool?: Pick<DeclarativeTool, 'inputs'>): Record<string, unknown> {
  if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
    const o = raw as Record<string, unknown>;
    if (!tool?.inputs.length) return o;
    const out: Record<string, unknown> = {};
    const values = Object.values(o);
    tool.inputs.forEach((f, i) => {
      if (f.name in o && o[f.name] != null) out[f.name] = o[f.name];
      else if (typeof values[i] === 'string' || typeof values[i] === 'number' || typeof values[i] === 'boolean') {
        out[f.name] = values[i];
      }
    });
    return Object.keys(out).length ? out : o;
  }
  return {};
}

function asCall(v: unknown, tools: Pick<DeclarativeTool, 'name' | 'inputs'>[]): ParsedToolCall | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const name = String(o.name ?? o.tool ?? o.tool_name ?? o.function ?? '').trim();
  const argsRaw = o.arguments ?? o.parameters ?? o.args ?? o.names;
  const byName = name ? matchTool(name, tools) : undefined;
  if (byName) return { name: byName.name, arguments: asArgs(argsRaw, byName) };

  const blob = JSON.stringify(o).toLowerCase();
  const byParam = tools.find((t) => t.inputs.some((f) => blob.includes(`"${f.name.toLowerCase()}"`)));
  if (byParam) return { name: byParam.name, arguments: asArgs(argsRaw ?? o, byParam) };
  if (tools.length === 1) return { name: tools[0].name, arguments: asArgs(argsRaw ?? o, tools[0]) };
  return null;
}

function collect(v: unknown, tools: Pick<DeclarativeTool, 'name' | 'inputs'>[]): ParsedToolCall[] {
  if (Array.isArray(v)) return v.map((row) => asCall(row, tools)).filter((c): c is ParsedToolCall => Boolean(c));
  const one = asCall(v, tools);
  return one ? [one] : [];
}

export function toolParseTargets(
  tools: DeclarativeTool[],
  llmTools: { name: string }[] = [],
): ToolCallTarget[] {
  const out: ToolCallTarget[] = [];
  const seen = new Set<string>();
  for (const t of tools) {
    if (seen.has(t.name)) continue;
    seen.add(t.name);
    out.push({ name: t.name, inputs: t.inputs });
  }
  for (const t of llmTools) {
    if (seen.has(t.name)) continue;
    seen.add(t.name);
    out.push({ name: t.name, inputs: [] });
  }
  return out;
}

/** Recover a tool call from XML tags or Hammer JSON when the native parser misses it. */
export function parseLeakedToolCalls(text: string, tools: ToolCallTarget[]): ParsedToolCall[] {
  const raw = (text ?? '').replace(/<think\b[^>]*>[\s\S]*?<\/think>/gi, ' ');
  const blocks = [...raw.matchAll(/<tool_call\b[^>]*>([\s\S]*?)(?:<\/tool_call>|$)/gi)];
  for (const m of blocks) {
    const json = tryJson(m[1] ?? '');
    const calls = json ? collect(json, tools) : [];
    if (calls.length) return calls;
  }
  const hammer = raw.match(/\[\s*\{\s*"name"\s*:[\s\S]*\}\s*\]/);
  if (hammer) {
    const json = tryJson(hammer[0]);
    const calls = json ? collect(json, tools) : [];
    if (calls.length) return calls;
  }
  return [];
}
