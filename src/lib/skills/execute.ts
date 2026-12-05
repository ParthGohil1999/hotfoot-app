import { runCapability } from '@/lib/capabilities/engine';
import { flowToCapability, toolToCapability } from '@/lib/capabilities/adapters';
import { callMcpTool } from '@/lib/mcp/client';
import { requestToolApproval } from '@/lib/skills/approval';
import { resolveSkillByName, type ResolvedSkill } from '@/lib/skills/catalog';
import { fillToolArgs, missingFields } from '@/lib/tools/fill';
import type { ToolRunResult } from '@/lib/tools/types';

export type SkillRunOutcome = {
  ok: boolean;
  output: string;
  ran?: ToolRunResult;
  asked?: boolean;
  how?: 'tool' | 'gps' | 'ip' | 'named';
};

export async function executeSkillByName(
  name: string,
  args: Record<string, unknown>,
  opts?: {
    query?: string;
    extra?: { imagePath?: string; filePath?: string; userText?: string; priorUser?: string[] };
    unattended?: boolean;
  },
): Promise<SkillRunOutcome | null> {
  const resolved = await resolveSkillByName(name);
  if (!resolved) return null;
  return executeResolvedSkill(resolved, args, opts);
}

export async function executeResolvedSkill(
  resolved: ResolvedSkill,
  args: Record<string, unknown>,
  opts?: {
    query?: string;
    extra?: { imagePath?: string; filePath?: string; userText?: string; priorUser?: string[] };
    unattended?: boolean;
  },
): Promise<SkillRunOutcome> {
  if (resolved.source === 'flow') {
    const out = await runCapability(flowToCapability(resolved.flow), args);
    return { ok: out.ok, output: out.output };
  }

  if (resolved.source === 'mcp') {
    const m = resolved.mcp;
    if (m.needsApproval) {
      const approval = await requestToolApproval(
        {
          skillName: m.name,
          description: `Allow ${m.name} with ${JSON.stringify(args).slice(0, 120)}?`,
          payload: args,
        },
        { unattended: opts?.unattended },
      );
      if (!approval.approved) {
        return { ok: false, output: approval.message };
      }
    }
    try {
      const output = await callMcpTool(m, args);
      return { ok: true, output };
    } catch (e) {
      return { ok: false, output: e instanceof Error ? e.message : String(e) };
    }
  }

  const def = resolved.tool;
  const filled = fillToolArgs(def, args, opts?.query ?? '');
  const miss = missingFields(def, filled);
  if (miss.length) {
    return { ok: false, output: 'Missing required parameters.', asked: true };
  }
  const capOut = await runCapability(toolToCapability(def), filled, opts?.extra);
  if (capOut.ran) {
    return { ok: capOut.ok, output: capOut.output, ran: capOut.ran, how: 'tool' };
  }
  return { ok: capOut.ok, output: capOut.output, how: 'tool' };
}
