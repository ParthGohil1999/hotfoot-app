import { tavilyResearch, type TavilyResearchResult, type TavilySnippet } from '@/lib/tools/web-search';
import { logDraft } from '@/lib/log';

export type DraftResearchContext = {
  queries: string[];
  snippets: TavilySnippet[];
  answer?: string;
  hadKey: boolean;
  truncated: boolean;
};

const MAX_CONTEXT_CHARS = 4000;

/** Generic search queries — no app/service names hardcoded. */
export function buildResearchQueries(prompt: string): string[] {
  const idea = prompt.trim().slice(0, 200);
  if (!idea) return [];
  const year = new Date().getFullYear();
  return [
    `${idea} mobile app deep link URL scheme ${year}`,
    `${idea} official API documentation ${year}`,
  ].slice(0, 2);
}

function mergeSnippets(results: TavilyResearchResult[]): TavilySnippet[] {
  const seen = new Set<string>();
  const out: TavilySnippet[] = [];
  for (const r of results) {
    for (const s of r.snippets) {
      const key = s.url.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(s);
      if (out.length >= 8) return out;
    }
  }
  return out;
}

function formatResearchContext(ctx: DraftResearchContext): string {
  const parts: string[] = [];
  if (ctx.answer) parts.push(`Summary: ${ctx.answer}`);
  for (const s of ctx.snippets) {
    parts.push(`- ${s.title}\n  ${s.url}\n  ${s.text}`);
  }
  let text = parts.join('\n\n');
  if (text.length > MAX_CONTEXT_CHARS) {
    text = `${text.slice(0, MAX_CONTEXT_CHARS)}\n…(truncated)`;
    ctx.truncated = true;
  }
  return text;
}

export async function researchForDraft(prompt: string): Promise<{
  context: DraftResearchContext;
  formatted: string;
}> {
  const queries = buildResearchQueries(prompt);
  const results: TavilyResearchResult[] = [];
  let hadKey = true;

  logDraft('research start', { queries: queries.length });

  for (const q of queries) {
    const r = await tavilyResearch(q);
    if (!r.ok && !r.snippets.length && r.error?.includes('Tavily API key')) {
      hadKey = false;
      logDraft('research no key');
      break;
    }
    logDraft('research query', { ok: r.ok, snippets: r.snippets.length, hasAnswer: Boolean(r.answer) });
    if (r.ok) results.push(r);
  }

  const snippets = mergeSnippets(results);
  const answer = results.find((r) => r.answer)?.answer;

  const context: DraftResearchContext = {
    queries,
    snippets,
    answer,
    hadKey,
    truncated: false,
  };

  logDraft('research done', { snippets: snippets.length, hadKey, hasAnswer: Boolean(answer) });

  return {
    context,
    formatted: snippets.length || answer ? formatResearchContext(context) : '',
  };
}
