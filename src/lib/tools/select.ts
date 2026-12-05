import type { TurnIntent } from '@/lib/intent/detect';
import { looksLikeWeatherAsk } from '@/lib/intent/detect';
import type { CatalogSkill } from '@/lib/skills/catalog';
import { listCatalogSkills } from '@/lib/skills/catalog';
import { retrieveSimilarFlows } from '@/lib/flows/embed';
import { listFlows } from '@/lib/flows/store';
import { scoreFlow } from '@/lib/flows/match';
import { retrieveSimilarMcpTools } from '@/lib/mcp/embed';
import { listMcpTools } from '@/lib/mcp/store';
import type { RankedTool } from '@/lib/tools/embed';
import { retrieveSimilarTools } from '@/lib/tools/embed';
import type { DeclarativeTool } from '@/lib/tools/types';
import { isHiddenCatalogTool } from '@/lib/tools/types';

export const TOOL_PASS_CAP = 8;

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);
}

export function scoreTool(tool: DeclarativeTool, text: string): number {
  const blob = tokens(`${tool.name} ${tool.description} ${tool.steps.map((s) => s.action).join(' ')}`);
  const msg = new Set(tokens(text));
  let n = 0;
  for (const t of blob) if (msg.has(t)) n += 1;
  if (text.toLowerCase().includes(tool.name.replace(/_/g, ' '))) n += 4;
  return n;
}

export function isCustomHttpTool(tool: DeclarativeTool): boolean {
  if (tool.builtin || tool.id.startsWith('builtin-')) return false;
  return tool.steps.some((s) => s.action === 'http');
}

function uniqSkills(skills: CatalogSkill[]): CatalogSkill[] {
  const seen = new Set<string>();
  const out: CatalogSkill[] = [];
  for (const s of skills) {
    if (seen.has(s.catalogKey)) continue;
    seen.add(s.catalogKey);
    out.push(s);
  }
  return out;
}

function recipeSkillFromTool(tool: DeclarativeTool): CatalogSkill {
  return {
    source: tool.builtin ? 'builtin' : 'recipe',
    id: tool.id,
    name: tool.name,
    description: tool.description,
    enabled: tool.enabled !== false && !tool.archived,
    needsNetwork: tool.needsNetwork,
    catalogKey: `recipe:${tool.id}`,
  };
}

/** Unified skill pick — recipes + flows + MCP via vector retrieve. */
export async function selectSkillsForTurn(
  intent: TurnIntent,
  text: string,
  allowedKeys?: Set<string>,
): Promise<{ skills: CatalogSkill[]; topScore: number }> {
  if (intent === 'vision' || intent === 'ocr') return { skills: [], topScore: 0 };

  const catalog = await listCatalogSkills();
  let pool = allowedKeys ? catalog.filter((s) => allowedKeys.has(s.catalogKey)) : catalog;
  if (!pool.length) return { skills: [], topScore: 0 };

  const recipes = pool.filter((s) => s.source === 'builtin' || s.source === 'recipe');
  const flows = pool.filter((s) => s.source === 'flow');
  const mcp = pool.filter((s) => s.source === 'mcp');

  const recipeTools = (await import('@/lib/tools/store').then((m) => m.listTools())).filter(
    (t) => !isHiddenCatalogTool(t) && recipes.some((r) => r.id === t.id),
  );
  const flowDefs = (await listFlows()).filter((f) => flows.some((x) => x.id === f.id));
  const mcpDefs = (await listMcpTools()).filter((m) => mcp.some((x) => x.id === m.mcpToolId));

  const [rankedRecipes, rankedFlows, rankedMcp] = await Promise.all([
    retrieveSimilarTools(text, recipeTools, TOOL_PASS_CAP),
    retrieveSimilarFlows(text, flowDefs, TOOL_PASS_CAP),
    retrieveSimilarMcpTools(text, mcpDefs, TOOL_PASS_CAP),
  ]);

  type Scored = { skill: CatalogSkill; score: number };
  const scored: Scored[] = [
    ...rankedRecipes.map((r) => ({ skill: recipeSkillFromTool(r.tool), score: r.score })),
    ...rankedFlows.map((r) => ({
      skill: {
        source: 'flow' as const,
        id: r.flow.id,
        name: r.flow.name,
        description: r.flow.description,
        enabled: true,
        catalogKey: `flow:${r.flow.id}`,
      },
      score: r.score,
    })),
    ...rankedMcp.map((r) => ({
      skill: {
        source: 'mcp' as const,
        id: r.tool.mcpToolId,
        name: r.tool.name,
        description: r.tool.description,
        enabled: true,
        needsApproval: r.tool.needsApproval,
        needsNetwork: true,
        catalogKey: `mcp:${r.tool.mcpToolId}`,
      },
      score: r.score,
    })),
  ];
  scored.sort((a, b) => b.score - a.score);

  let picked = scored.slice(0, TOOL_PASS_CAP).map((s) => s.skill);
  const topScore = scored[0]?.score ?? 0;

  if (!picked.length) {
    const enabled = recipeTools.filter((t) => t.enabled);
    const recipeHits = [...enabled]
      .sort((a, b) => scoreTool(b, text) - scoreTool(a, text))
      .filter((t) => scoreTool(t, text) > 0)
      .slice(0, TOOL_PASS_CAP)
      .map(recipeSkillFromTool);
    const flowHits = flowDefs
      .filter((f) => scoreFlow(f, text) > 0)
      .sort((a, b) => scoreFlow(b, text) - scoreFlow(a, text))
      .slice(0, TOOL_PASS_CAP)
      .map((f) => ({
        source: 'flow' as const,
        id: f.id,
        name: f.name,
        description: f.description,
        enabled: true,
        catalogKey: `flow:${f.id}`,
      }));
    picked = uniqSkills([...flowHits, ...recipeHits]).slice(0, TOOL_PASS_CAP);
  }

  const wx = pool.filter((s) => s.name === 'get_weather' || /weather/i.test(s.name));
  const web = pool.filter((s) => s.name === 'web_search');

  if (looksLikeWeatherAsk(text) && wx.length) {
    picked = uniqSkills([...wx, ...picked]);
  }
  const todoTools = pool.filter((s) => /\btodo/i.test(`${s.name} ${s.description}`));
  if (/\b(todo(?:s| list| items)?|to-do|task list|checklist)\b/i.test(text) && todoTools.length) {
    picked = uniqSkills([...todoTools, ...picked]);
  }
  const namedFlows = flowDefs
    .filter((f) => scoreFlow(f, text) >= 2)
    .map((f) => ({
      source: 'flow' as const,
      id: f.id,
      name: f.name,
      description: f.description,
      enabled: true,
      catalogKey: `flow:${f.id}`,
    }));
  if (namedFlows.length) picked = uniqSkills([...namedFlows, ...picked]);
  if (intent === 'flow') {
    const flowSkills = flowDefs.map((f) => ({
      source: 'flow' as const,
      id: f.id,
      name: f.name,
      description: f.description,
      enabled: true,
      catalogKey: `flow:${f.id}`,
    }));
    picked = uniqSkills([...flowSkills, ...picked]);
  }
  if (intent === 'web_search' && web.length) {
    picked = uniqSkills([...picked, ...web]);
  }

  return { skills: uniqSkills(picked).slice(0, TOOL_PASS_CAP), topScore };
}

/** Legacy recipe-only pick */
export async function selectToolsForTurn(
  intent: TurnIntent,
  text: string,
  tools: DeclarativeTool[],
  prefetched?: RankedTool[],
): Promise<DeclarativeTool[]> {
  const enabled = tools.filter((t) => t.enabled);
  if (!enabled.length) return [];
  if (intent === 'vision' || intent === 'ocr') return [];

  const ranked = prefetched ?? (await retrieveSimilarTools(text, enabled, TOOL_PASS_CAP));
  let picked = ranked.map((r) => r.tool);
  if (!picked.length) {
    picked = [...enabled]
      .sort((a, b) => scoreTool(b, text) - scoreTool(a, text))
      .filter((t) => scoreTool(t, text) > 0)
      .slice(0, TOOL_PASS_CAP);
  }

  const web = enabled.filter((t) => t.name === 'web_search' || t.steps.some((s) => s.action === 'web_search'));
  const wx = enabled.filter(
    (t) => t.name === 'get_weather' || t.id === 'builtin-weather' || /weather/i.test(t.name),
  );

  if (looksLikeWeatherAsk(text) && wx.length) {
    const seen = new Set<string>();
    picked = [...wx, ...picked].filter((t) => {
      if (seen.has(t.id)) return false;
      seen.add(t.id);
      return true;
    });
  }

  if (intent === 'web_search') {
    const seen = new Set<string>();
    return [...picked, ...web]
      .filter((t) => {
        if (seen.has(t.id)) return false;
        seen.add(t.id);
        return true;
      })
      .slice(0, TOOL_PASS_CAP);
  }

  return picked.slice(0, TOOL_PASS_CAP);
}

export function keywordTopTools(text: string, tools: DeclarativeTool[]): DeclarativeTool[] {
  const enabled = tools.filter((t) => t.enabled);
  return [...enabled]
    .sort((a, b) => scoreTool(b, text) - scoreTool(a, text))
    .filter((t) => scoreTool(t, text) > 0)
    .slice(0, TOOL_PASS_CAP);
}
