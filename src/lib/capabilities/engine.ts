import { runFlow, type FlowRunResult } from '@/lib/flows/run';
import { runDeclarativeTool, type RunCtx } from '@/lib/tools/runner';
import type { ToolRunResult } from '@/lib/tools/types';

import { capabilityToFlow, capabilityToTool } from '@/lib/capabilities/adapters';
import type { CapabilityDefinition } from '@/lib/capabilities/schema';

const FLOW_ONLY_BLOCKS = new Set(['llm', 'scrape', 'json_pick']);
const PHONE_ACTION_BLOCKS = new Set(['open_url', 'share', 'clipboard']);

/** Whether this capability must run through the flow engine (multi-step / reasoning). */
export function usesFlowEngine(def: CapabilityDefinition): boolean {
  if (def.kind === 'flow') return true;
  if (def.blocks.length >= 4) return true;
  if (def.blocks.some((b) => FLOW_ONLY_BLOCKS.has(b.kind))) return true;
  const phoneActions = def.blocks.filter((b) => PHONE_ACTION_BLOCKS.has(b.kind));
  if (phoneActions.length && def.blocks.length > 1) return true;
  if (phoneActions.length && def.blocks.some((b) => b.kind === 'llm')) return true;
  return false;
}

export type CapabilityRunResult = {
  ok: boolean;
  output: string;
  steps?: { kind: string; ok: boolean; output: string }[];
  ran?: ToolRunResult;
};

function pickJsonPath(obj: unknown, path: string): unknown {
  const parts = path.replace(/^\$\.?/, '').split('.').filter(Boolean);
  let cur: unknown = obj;
  for (const p of parts) {
    if (cur == null || typeof cur !== 'object') return undefined;
    cur = (cur as Record<string, unknown>)[p];
  }
  return cur;
}

/** json_pick block helper — dot-path into prior JSON output. */
export function runJsonPick(source: string, path: string): { ok: boolean; output: string } {
  try {
    const parsed = JSON.parse(source) as unknown;
    const picked = pickJsonPath(parsed, path);
    if (picked == null) return { ok: false, output: 'No value at path' };
    if (Array.isArray(picked)) {
      return { ok: true, output: JSON.stringify(picked.slice(0, 50)) };
    }
    return { ok: true, output: JSON.stringify(picked) };
  } catch {
    return { ok: false, output: 'Invalid JSON source' };
  }
}

/** Single execution entry for recipes and flows. */
export async function runCapability(
  def: CapabilityDefinition,
  args: Record<string, unknown>,
  extra: RunCtx = {},
): Promise<CapabilityRunResult> {
  if (usesFlowEngine(def)) {
    const flow = capabilityToFlow(def);
    const jsonBlocks = def.blocks.filter((b) => b.kind === 'json_pick');
    if (!jsonBlocks.length) {
      const out: FlowRunResult = await runFlow(flow, args);
      return { ok: out.ok, output: out.output, steps: out.steps };
    }
    const steps: CapabilityRunResult['steps'] = [];
    let last = '';
    const vars: Record<string, string> = {};
    for (const v of def.variables) {
      const fromArg = args[v.name];
      vars[v.name] = fromArg != null && String(fromArg).trim() ? String(fromArg).trim() : (v.defaultValue ?? '');
    }
    for (const block of def.blocks) {
      if (block.kind === 'json_pick') {
        const src = vars[block.config.sourceVar ?? ''] ?? last;
        const ran = runJsonPick(src, block.config.path ?? '');
        last = ran.output;
        if (block.config.resultVar) vars[block.config.resultVar] = ran.output;
        steps.push({ kind: 'json_pick', ok: ran.ok, output: ran.output.slice(0, 4000) });
        continue;
      }
      const mini = capabilityToFlow({ ...def, blocks: [block] });
      const out = await runFlow(mini, args);
      last = out.output;
      steps.push(...out.steps);
    }
    return { ok: true, output: last, steps };
  }

  const tool = capabilityToTool(def);
  const jsonFirst = def.blocks.find((b) => b.kind === 'json_pick');
  if (jsonFirst && def.blocks.length === 1) {
    const src = String(args[jsonFirst.config.sourceVar ?? 'body'] ?? '');
    const ran = runJsonPick(src, jsonFirst.config.path ?? '');
    return { ok: ran.ok, output: ran.output };
  }
  const ran = await runDeclarativeTool(tool, args, extra);
  return { ok: ran.ok, output: ran.output, ran, steps: ran.steps.map((s) => ({ kind: s.action, ok: s.ok, output: s.output })) };
}
