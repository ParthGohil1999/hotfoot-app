import type { FlowDefinition } from '@/lib/flows/schema';
import { retrieveSimilarFlows } from '@/lib/flows/embed';
import { listFlows } from '@/lib/flows/store';
import { logChat } from '@/lib/log';
import type { DeclarativeTool } from '@/lib/tools/types';
import { listTools } from '@/lib/tools/store';
import { scoreTool } from '@/lib/tools/select';

import {
  EMBED_DIRECT_MIN,
  EMBED_HIGH_MIN,
  matchExamplePrompt,
  hasExamplePrompts,
  scoreFlowLike,
} from '@/lib/capabilities/score';

export type CapabilityConfidence = 'high' | 'medium';

export type FlowRouteResult = {
  kind: 'flow';
  flow: FlowDefinition;
  confidence: CapabilityConfidence;
  keyword: number;
  embed: number;
  exampleHit: boolean;
  reason: string;
};

export type RecipeRouteResult = {
  kind: 'recipe';
  tool: DeclarativeTool;
  confidence: CapabilityConfidence;
  keyword: number;
  reason: string;
};

export type CapabilityRouteResult = FlowRouteResult | RecipeRouteResult;

export type CapabilityHint = {
  kind: 'flow' | 'recipe';
  id: string;
  name: string;
  label: string;
};

function minQueryLen(examples?: FlowDefinition['examples']): number {
  return hasExamplePrompts(examples) ? 4 : 8;
}

function nameTokensMatch(flow: FlowDefinition, text: string): boolean {
  const nameToks = flow.name
    .replace(/_/g, ' ')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && w !== 'filter' && w !== 'flow');
  if (!nameToks.length) return false;
  const msg = new Set(
    text
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2),
  );
  return nameToks.every((w) => msg.has(w));
}

function acceptFlowMatch(
  flow: FlowDefinition,
  text: string,
  keyword: number,
  embed: number,
  embedSameFlow: boolean,
  exampleHit: boolean,
): CapabilityConfidence | null {
  if (exampleHit) return 'high';
  if (keyword >= 2) return 'high';
  if (embedSameFlow && embed >= EMBED_HIGH_MIN) return 'high';
  if (embedSameFlow && embed >= EMBED_DIRECT_MIN) return 'medium';
  if (keyword >= 1 && nameTokensMatch(flow, text)) return 'medium';
  return null;
}

/** Pick best flow for direct execution or hint. */
export async function routeFlow(text: string, forceFlowId?: string): Promise<FlowRouteResult | null> {
  const q = text.trim();
  if (!q && !forceFlowId) return null;
  const enabled = (await listFlows()).filter((f) => f.enabled && f.name.trim());
  if (!enabled.length) return null;

  if (forceFlowId) {
    const forced = enabled.find((f) => f.id === forceFlowId);
    if (forced) {
      return {
        kind: 'flow',
        flow: forced,
        confidence: 'high',
        keyword: scoreFlowLike(forced.name, forced.description, forced.variables, forced.examples, q),
        embed: 1,
        exampleHit: false,
        reason: 'forced',
      };
    }
  }

  const shortOk = enabled.some((f) => q.length >= minQueryLen(f.examples));
  if (!shortOk && q.length < 8) return null;

  const ranked = await retrieveSimilarFlows(q, enabled, 5);
  const topVec = ranked[0];
  let best: FlowDefinition | null = topVec?.flow ?? null;
  let bestKeyword = best ? scoreFlowLike(best.name, best.description, best.variables, best.examples, q) : 0;

  for (const f of enabled) {
    if (q.length < minQueryLen(f.examples) && q.length < 8) continue;
    const kw = scoreFlowLike(f.name, f.description, f.variables, f.examples, q);
    const ex = matchExamplePrompt(f.examples, q);
    const combined = kw + (ex?.score ?? 0);
    const bestEx = best ? matchExamplePrompt(best.examples, q)?.score ?? 0 : 0;
    if (combined > bestKeyword + bestEx) {
      best = f;
      bestKeyword = kw;
    }
    if (ex && ex.score >= 8) {
      best = f;
      bestKeyword = Math.max(bestKeyword, kw);
      break;
    }
  }

  if (!best) return null;

  const example = matchExamplePrompt(best.examples, q);
  const exampleHit = Boolean(example && example.score >= 6);
  const keyword = scoreFlowLike(best.name, best.description, best.variables, best.examples, q);
  const embed = ranked.find((r) => r.flow.id === best!.id)?.score ?? 0;
  const embedSameFlow = topVec?.flow.id === best.id || embed >= EMBED_DIRECT_MIN;

  const confidence = acceptFlowMatch(best, q, keyword, embed, embedSameFlow, exampleHit);
  if (!confidence) return null;

  const reason = exampleHit
    ? 'example_prompt'
    : keyword >= 2
      ? 'keyword'
      : embed >= EMBED_DIRECT_MIN
        ? 'embed'
        : 'keyword_partial';

  logChat('capability route', {
    kind: 'flow',
    flow: best.name,
    confidence,
    keyword,
    embed: Number(embed.toFixed(3)),
    exampleHit,
    reason,
  });

  return {
    kind: 'flow',
    flow: best,
    confidence,
    keyword,
    embed,
    exampleHit,
    reason,
  };
}

/** High-confidence flows run direct; medium returns hint only. */
export async function routeCapability(
  text: string,
  opts?: { forceFlowId?: string },
): Promise<{
  direct: CapabilityRouteResult | null;
  hint: CapabilityHint | null;
}> {
  const flowRoute = await routeFlow(text, opts?.forceFlowId);
  if (!flowRoute) return { direct: null, hint: null };

  if (flowRoute.confidence === 'high') {
    return { direct: flowRoute, hint: null };
  }

  return {
    direct: null,
    hint: {
      kind: 'flow',
      id: flowRoute.flow.id,
      name: flowRoute.flow.name,
      label: `Run ${flowRoute.flow.name.replace(/_/g, ' ')}?`,
    },
  };
}

export async function pickMatchingFlow(text: string): Promise<FlowDefinition | null> {
  const route = await routeFlow(text);
  if (!route || route.confidence !== 'high') return null;
  return route.flow;
}

export async function pickMatchingFlowMedium(text: string): Promise<CapabilityHint | null> {
  const { hint } = await routeCapability(text);
  return hint;
}

export function fillFlowArgs(flow: FlowDefinition, query: string): Record<string, unknown> {
  const trimmed = query.trim();
  const leftover = leftoverTopic(query, flow);
  const args: Record<string, unknown> = { input: trimmed };
  for (const v of flow.variables) {
    const n = v.name.toLowerCase();
    if (/\b(path|page|url)\b/.test(n) && /\bnewest\b/i.test(query)) {
      args[v.name] = 'newest';
      continue;
    }
    if (/topic|subject|title|query|interest/.test(n)) {
      args[v.name] = leftover || v.defaultValue || trimmed;
      continue;
    }
    if (/recipient|audience|^to$|email/.test(n)) {
      args[v.name] = v.defaultValue ?? '';
      continue;
    }
    if (/tone|style|voice/.test(n)) {
      args[v.name] = v.defaultValue ?? '';
      continue;
    }
    if (/^input$/.test(n)) {
      args[v.name] = trimmed || v.defaultValue || '';
      continue;
    }
    args[v.name] = v.defaultValue ?? '';
  }
  return args;
}

function leftoverTopic(query: string, flow: FlowDefinition): string {
  let t = query.toLowerCase();
  const toks = flow.name
    .replace(/_/g, ' ')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);
  for (const w of toks) {
    t = t.replace(new RegExp(`\\b${w}\\b`, 'gi'), ' ');
  }
  t = t
    .replace(/\b(please|show|tell|find|get|fetch|give|me|the|on|from|about|front|page)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return t;
}

/** Recipe direct route (keyword-strong custom tools). */
export async function routeRecipe(text: string): Promise<RecipeRouteResult | null> {
  const q = text.trim();
  if (q.length < 6) return null;
  const tools = (await listTools()).filter((t) => t.enabled !== false && !t.builtin);
  if (!tools.length) return null;
  let best: DeclarativeTool | null = null;
  let bestScore = 0;
  for (const t of tools) {
    const s = scoreTool(t, q);
    if (s > bestScore) {
      best = t;
      bestScore = s;
    }
  }
  if (!best || bestScore < 3) return null;
  logChat('capability route', { kind: 'recipe', tool: best.name, keyword: bestScore, confidence: 'high' });
  return {
    kind: 'recipe',
    tool: best,
    confidence: 'high',
    keyword: bestScore,
    reason: 'keyword',
  };
}
