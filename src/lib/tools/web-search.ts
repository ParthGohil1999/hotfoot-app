import type { LiveEnvelope } from '@/lib/widgets/kinds';
import { tryGps } from '@/lib/tools/gps';
import { resolveLiveTurn, userQuery, type ResolvedLive } from '@/lib/tools/live-slots';

export {
  parseFx,
  parseFxFromOnly,
  userQuery,
  wantsLiveLookup,
} from '@/lib/tools/live-slots';

const UA = 'Wingman/1.0 (on-device assistant)';
const TAVILY_SEARCH = 'https://api.tavily.com/search';
const NO_KEY =
  'Live search needs a Tavily API key. Paste it in Settings, then ask again.';

export const SEARCH_API_KEY = 'tavilyApiKey';

type SearchHit = { id: string; title: string; href?: string; snippet?: string; domain?: string };

function domainOf(href?: string): string | undefined {
  if (!href) return undefined;
  try {
    return new URL(href).hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

export type TavilySnippet = { title: string; url: string; text: string };

export type TavilyResearchResult = {
  ok: boolean;
  query: string;
  answer?: string;
  snippets: TavilySnippet[];
  error?: string;
};

export async function resolveTavilyKey(): Promise<string> {
  try {
    const { getSetting } = await import('@/lib/storage/db');
    const stored = (await getSetting(SEARCH_API_KEY))?.trim();
    if (stored) return stored;
  } catch {
    /* db not open yet */
  }
  return process.env.EXPO_PUBLIC_TAVILY_API_KEY?.trim() ?? '';
}

type TavilyResult = {
  url?: string;
  title?: string;
  content?: string;
};

type TavilySearch = {
  answer?: string | null;
  results?: TavilyResult[];
};

function pack(env: LiveEnvelope): { ok: boolean; output: string } {
  return { ok: true, output: JSON.stringify(env) };
}

/** Basic Search only — 1 credit. Never advanced / extract / crawl. */
async function tavilySearch(query: string, key: string): Promise<LiveEnvelope | null> {
  const q = query.trim();
  if (q.length < 2) return null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const res = await fetch(TAVILY_SEARCH, {
      signal: ctrl.signal,
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
        'User-Agent': UA,
      },
      body: JSON.stringify({
        query: q,
        search_depth: 'basic',
        include_answer: 'basic',
        max_results: 5,
      }),
    });
    const raw = await res.text();
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        throw new Error('Tavily rejected the API key. Check it in Settings.');
      }
      if (res.status === 429) {
        throw new Error('Tavily is rate-limited. Try again in a moment.');
      }
      return null;
    }
    const json = JSON.parse(raw) as TavilySearch;
    const hits: SearchHit[] = [];
    for (const r of json.results ?? []) {
      const href = String(r.url ?? '').trim();
      const title = String(r.title ?? '').trim();
      if (!href.startsWith('http') || title.length < 2) continue;
      hits.push({
        id: `tav-${hits.length}`,
        title,
        href,
        snippet: r.content?.replace(/\s+/g, ' ').trim().slice(0, 280),
        domain: domainOf(href),
      });
      if (hits.length >= 5) break;
    }
    const answer = (json.answer ?? '').trim();
    const text = answer || (hits[0] ? `${hits[0].title}${hits[0].snippet ? ` — ${hits[0].snippet}` : ''}` : '');
    if (!text) return null;
    return { v: 1, text, hits: hits.length ? hits : undefined };
  } catch (e) {
    if (e instanceof Error && /Tavily/.test(e.message)) throw e;
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function corpus(env: LiveEnvelope): string {
  return [env.text, ...(env.hits ?? []).map((h) => `${h.title} ${h.snippet ?? ''}`)].join('\n');
}

function num(raw: string): number | null {
  const v = Number(raw.replace(/,/g, ''));
  return Number.isFinite(v) ? v : null;
}

function parseMoney(blob: string): { value: number; currency: string } | null {
  const cleaned = blob
    .replace(/market\s*caps?[^.\n]{0,120}/gi, ' ')
    .replace(/(\$?[\d,.]+)\s*(trillion|billion|million|tn|bn|mn)\b/gi, ' ')
    .replace(/\b(mcap|valuation)\b[^.\n]{0,80}/gi, ' ');

  const cued =
    cleaned.match(
      /(?:trading around|trading at|traded at|priced at|share price|stock price|price(?: of)?(?: is)?|last(?: trade)?|closes? at|currently(?: trading)? at|is now|stands at)\s*[\$₹€£]?\s*([\d,]+(?:\.\d{1,4})?)/i,
    ) ?? cleaned.match(/[\$₹€£]\s*([\d,]+(?:\.\d{1,4})?)/);
  if (!cued?.[1]) {
    const coded = cleaned.match(/([\d,]+(?:\.\d{1,4})?)\s*(USD|INR|EUR|GBP|JPY)\b/i);
    if (!coded?.[1]) return null;
    const value = num(coded[1]);
    if (value == null || value <= 0 || value > 10_000_000) return null;
    return { value, currency: coded[2].toUpperCase() };
  }
  const value = num(cued[1]);
  if (value == null || value <= 0 || value > 10_000_000) return null;
  if (/19\d{2}|20[0-3]\d/.test(cued[1]) && !cued[1].includes('.')) return null;
  let currency = 'USD';
  if (/₹/.test(cued[0]) || /\bINR\b|\brupees?\b/i.test(cleaned.slice(0, 240))) currency = 'INR';
  else if (/€/.test(cued[0]) || /\bEUR\b/i.test(cued[0])) currency = 'EUR';
  else if (/£/.test(cued[0]) || /\bGBP\b/i.test(cued[0])) currency = 'GBP';
  else {
    const code = cleaned.match(/\b(USD|INR|EUR|GBP|JPY)\b/);
    if (code) currency = code[1].toUpperCase();
  }
  return { value, currency };
}

function inferSymbol(blob: string, live: ResolvedLive): string {
  if (live.tickers[0]) return live.tickers[0];
  const paren = blob.match(/\(([A-Z]{1,5})\)/);
  if (paren?.[1]) return paren[1];
  const listed = blob.match(/\b(?:NASDAQ|NYSE|NSE|BSE|ticker)\s*[:/]?\s*([A-Z]{1,5})\b/i);
  if (listed?.[1]) return listed[1].toUpperCase();
  const sub = live.subject.replace(/[^A-Za-z0-9 ]/g, '').trim();
  return sub ? sub.slice(0, 12).toUpperCase() : 'QUOTE';
}

function parseChange(blob: string): { change?: number; changePct?: number } {
  const pct = blob.match(/([+-]?\d+(?:\.\d+)?)\s*%/);
  const abs = blob.match(/([+-]\d+(?:\.\d+)?)\s*(?:USD|INR|points?)?\b/);
  const changePct = pct ? num(pct[1]) ?? undefined : undefined;
  const change = abs && !/%/.test(abs[0]) ? num(abs[1]) ?? undefined : undefined;
  return { change, changePct };
}

function quotesFromSearch(env: LiveEnvelope, live: ResolvedLive): LiveEnvelope['quotes'] {
  if (live.kind !== 'quotes') return env.quotes;
  if (env.quotes?.length) return env.quotes;
  const blob = corpus(env);
  const money = (env.text ? parseMoney(env.text) : null) ?? parseMoney(blob);
  if (!money) return undefined;
  const { change, changePct } = parseChange(blob);
  return [
    {
      symbol: inferSymbol(blob, live),
      name: live.subject || undefined,
      price: money.value,
      currency: money.currency,
      change,
      changePct,
    },
  ];
}

function fxFromSearch(env: LiveEnvelope, live: ResolvedLive): LiveEnvelope['fx'] {
  if (env.fx) return env.fx;
  if (live.kind !== 'fx' || !live.fx) return undefined;
  const blob = corpus(env);
  const { amount, from, to } = live.fx;
  const pair =
    blob.match(
      new RegExp(
        `${amount}\\s*${from}\\s*(?:to|=|is|equals?)\\s*([\\d,]+(?:\\.\\d+)?)\\s*${to}`,
        'i',
      ),
    ) ??
    blob.match(new RegExp(`1\\s*${from}\\s*=\\s*([\\d,]+(?:\\.\\d+)?)\\s*${to}`, 'i')) ??
    blob.match(new RegExp(`${to}[^\\d]{0,16}([\\d,]+(?:\\.\\d{1,6})?)`, 'i'));
  const value = pair?.[1] ? num(pair[1]) : null;
  if (value == null || value <= 0) return undefined;
  const scaled = /1\s/.test(pair?.[0] ?? '') && amount !== 1 ? Number((value * amount).toFixed(4)) : value;
  return { amount, from, to, value: scaled };
}

function enrichEnvelope(env: LiveEnvelope, live: ResolvedLive): LiveEnvelope {
  const quotes = quotesFromSearch(env, live);
  const fx = fxFromSearch(env, live);
  return { ...env, ...(quotes ? { quotes } : {}), ...(fx ? { fx } : {}) };
}

async function searchQuery(raw: string, priorUser: string[]): Promise<string> {
  const live = resolveLiveTurn(raw, priorUser);
  if (live.kind === 'weather') {
    if (live.city && !live.nearby) return `current weather in ${live.city}`;
    const gps = await tryGps();
    if (gps) return `current weather at ${gps.latitude.toFixed(4)},${gps.longitude.toFixed(4)}`;
    if (live.city) return `current weather in ${live.city}`;
    return 'current local weather';
  }
  if (live.kind === 'quotes') return live.query;
  if (live.kind === 'fx' && live.fx) return live.query;
  return userQuery(raw);
}

/** Structured Tavily search for capability drafting (basic tier, max 5 results). */
export async function tavilyResearch(query: string): Promise<TavilyResearchResult> {
  const q = query.trim();
  if (q.length < 2) return { ok: false, query: q, snippets: [], error: 'Query too short' };
  const key = await resolveTavilyKey();
  if (!key) return { ok: false, query: q, snippets: [], error: NO_KEY };
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 20_000);
  try {
    const res = await fetch(TAVILY_SEARCH, {
      signal: ctrl.signal,
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        Authorization: `Bearer ${key}`,
        'User-Agent': UA,
      },
      body: JSON.stringify({
        query: q,
        search_depth: 'basic',
        include_answer: 'basic',
        max_results: 5,
      }),
    });
    const raw = await res.text();
    if (!res.ok) {
      if (res.status === 401 || res.status === 403) {
        return { ok: false, query: q, snippets: [], error: 'Tavily rejected the API key.' };
      }
      if (res.status === 429) {
        return { ok: false, query: q, snippets: [], error: 'Tavily rate-limited.' };
      }
      return { ok: false, query: q, snippets: [], error: `Tavily HTTP ${res.status}` };
    }
    const json = JSON.parse(raw) as TavilySearch;
    const snippets: TavilySnippet[] = [];
    for (const r of json.results ?? []) {
      const url = String(r.url ?? '').trim();
      const title = String(r.title ?? '').trim();
      if (!url.startsWith('http') || title.length < 2) continue;
      snippets.push({
        title,
        url,
        text: (r.content ?? '').replace(/\s+/g, ' ').trim().slice(0, 400),
      });
      if (snippets.length >= 5) break;
    }
    const answer = (json.answer ?? '').trim() || undefined;
    if (!snippets.length && !answer) {
      return { ok: false, query: q, snippets: [], error: 'No results' };
    }
    return { ok: true, query: q, answer, snippets };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    return { ok: false, query: q, snippets: [], error: msg };
  } finally {
    clearTimeout(timer);
  }
}

/** Live lookup: always a fresh Tavily basic Search. No Yahoo / wiki / DDG / cache. */
export async function liveLookup(
  query: string,
  priorUser: string[] | string = [],
  opts?: { verbatim?: boolean },
): Promise<{ ok: boolean; output: string }> {
  const prior = Array.isArray(priorUser) ? priorUser : [];
  const raw = userQuery(query);
  if (!raw) return { ok: false, output: 'No search query' };
  const key = await resolveTavilyKey();
  if (!key) return { ok: false, output: NO_KEY };
  const q = opts?.verbatim ? raw : await searchQuery(raw, prior);
  const live = opts?.verbatim ? null : resolveLiveTurn(raw, prior);
  try {
    const found = await tavilySearch(q, key);
    if (found) return pack(live ? enrichEnvelope(found, live) : found);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/Tavily/.test(msg)) return { ok: false, output: msg };
  }
  return {
    ok: false,
    output: 'No live facts for that search. Try a more specific question.',
  };
}

export function looksLikeEmptySearchDump(output: string): boolean {
  const t = (output ?? '').trim();
  if (!t) return true;
  if (t === NO_KEY) return false;
  try {
    const j = JSON.parse(t) as Record<string, unknown>;
    if (j.v === 1 && typeof j.text === 'string') return !String(j.text).trim();
  } catch {
    /* not json */
  }
  return false;
}
