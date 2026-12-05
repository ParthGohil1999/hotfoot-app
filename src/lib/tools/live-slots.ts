/**
 * Live-lookup topics.
 *
 * Chat history is never concatenated into FX / ticker / city parsers.
 * A new complete subject (Apple stock after USD/INR, weather after quotes, …)
 * always replaces the previous topic. History only fills missing slots of the
 * *same kind*, and only when this utterance is a linguistic follow-up.
 * Assistant replies are never part of the frame.
 */

import { looksLikeLiveFact } from '@/lib/intent/detect';

export type LiveKind = 'fx' | 'quotes' | 'weather' | 'search' | 'none';

export type FxSlots = { amount: number; from?: string; to?: string };

export type LiveFrame = {
  kind: LiveKind;
  complete: boolean;
  text: string;
  fx: FxSlots | null;
  tickers: string[];
  /** Company phrase when we don't have a ticker yet ("tata", "samsung"). */
  subject: string;
  city: string;
  nearby: boolean;
};

export type ResolvedLive = {
  kind: LiveKind;
  query: string;
  tickers: string[];
  subject: string;
  fx: { amount: number; from: string; to: string } | null;
  city: string;
  nearby: boolean;
};

const ISO = new Set(
  `USD EUR GBP JPY INR CAD AUD CHF CNY KRW SGD HKD BRL MXN ZAR SEK NOK DKK PLN TRY RUB AED SAR THB PHP IDR MYR NZD TWD VND EGP ILS CZK HUF RON BGN ISK`.split(
    ' ',
  ),
);

const NAMES: [RegExp, string][] = [
  [/\b(?:us\s*)?dollars?\b|\busd\b/i, 'USD'],
  [/\b(?:indian\s*)?rupees?\b|\binr\b/i, 'INR'],
  [/\beuros?\b|\beur\b|€/i, 'EUR'],
  [/\bpounds?\b|\bgbp\b|\bsterling\b|£/i, 'GBP'],
  [/\byen\b|\bjpy\b|¥/i, 'JPY'],
  [/\byuan\b|\bcny\b|\brmb\b/i, 'CNY'],
];

const TICKER_STOP = new Set(
  'THE AND FOR USD INR EUR GBP WHAT WHATS TODAY PRICE STOCK SHARE'.split(' '),
);

const FOLLOW_HEAD =
  /^(and|also|what about|how about|hows about|now|same|instead|rather|again)\b/i;

export function userQuery(raw: string): string {
  let t = raw ?? '';
  if (/^Earlier notes \(use only if clearly relevant\):/i.test(t)) {
    const parts = t.split(/\n\n/);
    t = parts.length > 1 ? parts[parts.length - 1] : t.replace(/^Earlier notes \(use only if clearly relevant\):[^\n]*\n?/i, '');
  }
  return t
    .replace(/^Earlier notes \(use only if clearly relevant\):[\s\S]*?\n\n/i, '')
    .replace(/^memory[\s\S]*?\n\n/i, '')
    .replace(/^The user's name is[^\n]+\n+(?:User:\s*)?/i, '')
    .replace(/^\[(?:\d{4}-\d{2}-\d{2}[^\]]*)\]\s*(?:You|Wingman):\s*/i, '')
    .replace(/^User:\s*/i, '')
    .trim();
}

export function priorUserQueries(
  messages: { role: string; content: string }[],
  current = '',
): string[] {
  const cur = userQuery(current);
  const out: string[] = [];
  for (const m of messages) {
    if (m.role !== 'user') continue;
    const q = userQuery(m.content);
    if (q) out.push(q);
  }
  if (cur && out[out.length - 1] === cur) out.pop();
  return out;
}

function n(s: string): number {
  const v = Number(s);
  return Number.isFinite(v) && v > 0 ? v : 1;
}

function parseAmount(q: string): number {
  const dollar = q.match(/\$\s*(\d+(?:\.\d+)?)/);
  if (dollar) return n(dollar[1]);
  const beside =
    q.match(
      /(\d+(?:\.\d+)?)\s*(?:usd|eur|gbp|jpy|inr|cny|aud|cad|chf|dollars?|rupees?|euros?|pounds?|yen)\b/i,
    ) || q.match(/\b(?:usd|eur|gbp|inr)\s*(\d+(?:\.\d+)?)/i);
  if (beside) return n(beside[1]);
  return 1;
}

function parsePair(q: string): { from?: string; to?: string } {
  const pair = q.match(/\b([A-Za-z]{3})\s*(?:to|in|=|\/|-)\s*([A-Za-z]{3})\b/);
  if (pair) {
    const from = pair[1].toUpperCase();
    const to = pair[2].toUpperCase();
    if (ISO.has(from) && ISO.has(to) && from !== to) return { from, to };
  }
  const found: string[] = [];
  for (const [re, code] of NAMES) {
    if (re.test(q) && !found.includes(code)) found.push(code);
  }
  if (found.length >= 2) return { from: found[0], to: found[1] };
  if (found.length === 1) return { from: found[0] };
  return {};
}

/** Retail/commodity prices — never harvest ALLCAPS acronyms as tickers. */
export function looksLikeCommodityPrice(q: string): boolean {
  const t = userQuery(q);
  if (/\b(gallon|litres?|liters?|unleaded|diesel|petrol|pump price|heating oil)\b/i.test(t)) return true;
  if (/\b(regular|premium|mid-?grade)\s+gas\b/i.test(t)) return true;
  if (/\b(gas(?:oline)?|fuel)\b/i.test(t) && /\b(price|average|statewide|pump)\b/i.test(t)) return true;
  return false;
}

function windowAround(q: string, index: number, span = 32): string {
  return q.slice(Math.max(0, index - span), Math.min(q.length, index + span));
}

/** ALLCAPS is a ticker only next to equity language, not because the sentence has “price”. */
function parseTickers(query: string): string[] {
  const q = userQuery(query);
  const out: string[] = [];
  for (const m of q.matchAll(/\$([A-Za-z]{1,5})\b/g)) {
    const s = m[1].toUpperCase();
    if (!out.includes(s)) out.push(s);
  }
  for (const m of q.matchAll(/\b([A-Z]{1,5})\b/g)) {
    const s = m[1];
    if (TICKER_STOP.has(s) || ISO.has(s) || s.length < 2) continue;
    const around = windowAround(q, m.index ?? 0);
    if (
      !/\b(stocks?|shares?|ticker|nasdaq|nyse|nse|bse|quote|trading|premarket|after\s*hours)\b/i.test(around) &&
      !/\bprice\b/i.test(around)
    ) {
      continue;
    }
    if (looksLikeCommodityPrice(around) || looksLikeCommodityPrice(q)) continue;
    if (!out.includes(s)) out.push(s);
  }
  return out.slice(0, 6);
}

const STOCK_STOP = new Set(
  'the a an of for to in on at what whats whats today current live latest now please tell me how much is are was'.split(
    ' ',
  ),
);

function parseCryptoPair(q: string): { from: string; to: string } | null {
  const paren = [...q.matchAll(/\(([A-Za-z]{2,5})\)/g)].map((m) => m[1].toUpperCase());
  const codes = [...new Set(paren)].filter((s) => !ISO.has(s) && !TICKER_STOP.has(s));
  if (codes.length >= 2 && codes[0] !== codes[1]) return { from: codes[0], to: codes[1] };
  const named: string[] = [];
  if (/\bbitcoin\b|\bbtc\b/i.test(q)) named.push('BTC');
  if (/\bethereums?\b|\beth\b/i.test(q)) named.push('ETH');
  const u = [...new Set(named)];
  if (u.length >= 2) return { from: u[0], to: u[1] };
  return null;
}

function looksLikeStockAsk(q: string): boolean {
  if (looksLikeCommodityPrice(q) && !/\b(stocks?|shares?|ticker|nasdaq|nyse|nse|bse)\b/i.test(q)) {
    return false;
  }
  return /\b(stocks?|shares?|ticker|nasdaq|nyse|nse|bse)\b/i.test(q);
}

function looksLikeQuotesAsk(q: string): boolean {
  if (looksLikeStockAsk(q)) return true;
  if (/\$[A-Za-z]{1,5}\b/.test(q) && !looksLikeCommodityPrice(q)) return true;
  if (looksLikeCommodityPrice(q)) return false;
  return parseTickers(q).length > 0;
}

/** "Whats the tata stock price today?" → "tata" */
export function quoteSubject(raw: string): string {
  const t = userQuery(raw)
    .replace(/[?!.,]+$/g, '')
    .replace(/^(?:what(?:'s|s| is| are)|whats|tell me(?:\s+about)?|how much is)\s+/i, '')
    .replace(/^(and|also|what about|how about|hows about|now|same)\s+/i, '')
    .replace(/^(?:the\s+)?(?:current\s+|live\s+|latest\s+)?/i, '')
    .replace(/\s+(?:stock|share|ticker)?\s*(?:price|quote).*$/i, '')
    .replace(/\s+today$/i, '')
    .replace(/\b(stock|share|ticker|price|quote|today)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const words = t
    .split(/\s+/)
    .filter((w) => w.length > 1 && !STOCK_STOP.has(w.toLowerCase()));
  return words.join(' ').slice(0, 48);
}

function guessCity(text: string): string {
  const hit = text.match(/\bin\s+([A-Z][A-Za-z]+(?:\s+[A-Z][A-Za-z]+){0,2})\b/);
  if (hit?.[1] && !/^(The|This|Nearby)$/i.test(hit[1])) return hit[1];
  return '';
}

function wordCount(q: string): number {
  return q.split(/\s+/).filter(Boolean).length;
}

function isFollowUp(q: string, frame: LiveFrame): boolean {
  if (frame.complete) return false;
  const t = q.trim();
  const words = wordCount(t);
  if (FOLLOW_HEAD.test(t)) return true;
  if (/^(more|again|update|refresh|same)$/i.test(t)) return true;
  if (/^(in|to|for)\s+\S+/i.test(t) && words <= 6) return true;
  if (/\b(that|this|it|those|these|the same)\b/i.test(t) && words <= 8) return true;
  return false;
}

function fxComplete(fx: FxSlots | null): fx is { amount: number; from: string; to: string } {
  return Boolean(fx?.from && fx?.to && fx.from !== fx.to);
}

function blank(extra: Partial<LiveFrame> & Pick<LiveFrame, 'kind' | 'complete' | 'text'>): LiveFrame {
  return {
    fx: null,
    tickers: [],
    subject: '',
    city: '',
    nearby: false,
    ...extra,
  };
}

export function parseFrame(raw: string): LiveFrame {
  const text = userQuery(raw);
  const pair = parsePair(text);
  const amount = parseAmount(text);
  const fx: FxSlots | null =
    pair.from || pair.to ? { amount, from: pair.from, to: pair.to } : null;
  const weatherAsk = /\b(weather|forecast|raining|humidity|temperature|uv index)\b/i.test(text);
  const nearby = /\b(nearby|near me|around here|around me|where i am|current location|my location)\b/i.test(
    text,
  );
  const city = guessCity(text);
  const searchAsk = looksLikeLiveFact(text) || looksLikeCommodityPrice(text);

  if (weatherAsk) {
    return blank({
      kind: 'weather',
      complete: Boolean(city || nearby),
      text,
      city,
      nearby,
    });
  }

  const crypto = parseCryptoPair(text);
  if (crypto && /\b(bitcoin|btc|eth|ethereum|crypto|coin|exchange rate|convert)\b/i.test(text)) {
    return blank({
      kind: 'quotes',
      complete: true,
      text,
      tickers: [`${crypto.from}-${crypto.to}`],
    });
  }

  const equity =
    looksLikeStockAsk(text) || /\$[A-Za-z]{1,5}\b/.test(text);
  if ((searchAsk || looksLikeCommodityPrice(text)) && !equity) {
    return blank({ kind: 'search', complete: wordCount(text) >= 4, text });
  }

  if (looksLikeQuotesAsk(text)) {
    const tickers = parseTickers(text);
    const subject = quoteSubject(text);
    if (tickers.length || subject.length >= 2) {
      return blank({ kind: 'quotes', complete: true, text, tickers, subject });
    }
  }
  if (fxComplete(fx)) {
    return blank({ kind: 'fx', complete: true, text, fx });
  }
  if (fx && (pair.from || pair.to) && !looksLikeQuotesAsk(text)) {
    const looksFx =
      /\b(convert|exchange|\bfx\b|rate|worth)\b/i.test(text) || Boolean(pair.from || pair.to);
    if (looksFx) {
      return blank({ kind: 'fx', complete: false, text, fx });
    }
  }
  if (searchAsk) {
    return blank({ kind: 'search', complete: wordCount(text) >= 4, text });
  }
  return blank({ kind: 'none', complete: false, text, city, nearby });
}

function lastAnchor(priorUser: string[]): LiveFrame | null {
  for (let i = priorUser.length - 1; i >= 0 && i >= priorUser.length - 8; i--) {
    const f = parseFrame(priorUser[i]);
    if (f.kind === 'none') continue;
    return f;
  }
  return null;
}

function mergeFrames(prev: LiveFrame, cur: LiveFrame, curText: string): LiveFrame {
  const kind = cur.kind !== 'none' ? cur.kind : prev.kind;
  if (kind === 'quotes') {
    const tickers = cur.tickers.length ? cur.tickers : parseTickers(curText);
    const subject = quoteSubject(curText) || cur.subject || prev.subject;
    return blank({
      kind: 'quotes',
      complete: tickers.length > 0 || subject.length >= 2,
      text: curText,
      tickers,
      subject,
    });
  }
  if (kind === 'fx') {
    const base = prev.kind === 'fx' ? prev.fx : null;
    const explicitAmount = /\$\s*\d/.test(curText) || /\d+(?:\.\d+)?\s*(?:usd|eur|gbp|jpy|inr|cny|dollars?|rupees?|euros?|pounds?|yen)\b/i.test(curText);
    let from = cur.fx?.from && cur.fx.to ? cur.fx.from : base?.from;
    let to = cur.fx?.from && cur.fx.to ? cur.fx.to : cur.fx?.to ?? base?.to;
    const only = cur.fx?.from && !cur.fx.to ? cur.fx.from : undefined;
    if (only && !(cur.fx?.from && cur.fx.to)) {
      if (only === from) to = base?.to !== only ? base?.to : to;
      else to = only;
    }
    if (from && to && from === to) to = base?.to && base.to !== from ? base.to : undefined;
    const fx: FxSlots = {
      amount: explicitAmount ? (cur.fx?.amount ?? 1) : (base?.amount ?? cur.fx?.amount ?? 1),
      from,
      to,
    };
    return blank({ kind: 'fx', complete: fxComplete(fx), text: curText, fx });
  }
  if (kind === 'weather') {
    const city = cur.city || prev.city;
    const nearby = cur.nearby || (!city && prev.nearby);
    return blank({
      kind: 'weather',
      complete: Boolean(city || nearby),
      text: curText,
      city,
      nearby,
    });
  }
  return blank({
    kind,
    complete: cur.complete || prev.complete,
    text: cur.complete ? curText : prev.text,
    city: cur.city || prev.city,
    nearby: cur.nearby || prev.nearby,
  });
}

function toResolved(frame: LiveFrame): ResolvedLive {
  const fx = fxComplete(frame.fx) ? { amount: frame.fx.amount, from: frame.fx.from, to: frame.fx.to } : null;
  let query = frame.text;
  if (frame.kind === 'fx' && fx) query = `${fx.amount} ${fx.from} to ${fx.to}`;
  else if (frame.kind === 'quotes' && frame.tickers.length) {
    query = frame.tickers.length === 1 ? `${frame.tickers[0]} stock` : frame.tickers.join(' ');
  } else if (frame.kind === 'quotes' && frame.subject) query = `${frame.subject} stock`;
  else if (frame.kind === 'weather' && frame.city) query = `weather in ${frame.city}`;
  else if (frame.kind === 'weather' && frame.nearby) query = 'weather nearby';
  return {
    kind: frame.kind,
    query,
    tickers: frame.kind === 'quotes' ? frame.tickers : [],
    subject: frame.kind === 'quotes' ? frame.subject : '',
    fx,
    city: frame.kind === 'weather' ? frame.city : '',
    nearby: frame.kind === 'weather' && frame.nearby,
  };
}

/**
 * Resolve this user turn against prior *user* turns only.
 * Complete current subject → history unused. Follow-up → same-kind slot fill.
 */
export function resolveLiveTurn(current: string, priorUser: string[] = []): ResolvedLive {
  const cur = parseFrame(current);
  if (cur.complete) return toResolved(cur);

  const follow = isFollowUp(cur.text, cur);
  const prev = follow ? lastAnchor(priorUser) : null;
  if (!prev) return toResolved(cur);

  if (cur.kind !== 'none' && cur.kind !== prev.kind) {
    // "in INR" after a stock is not an FX conversion of the previous rate.
    return toResolved(cur);
  }

  return toResolved(mergeFrames(prev, cur, cur.text));
}

export function parseFx(query: string, _legacyHint?: string): { amount: number; from: string; to: string } | null {
  const f = parseFrame(query);
  return fxComplete(f.fx) ? { amount: f.fx.amount, from: f.fx.from, to: f.fx.to } : null;
}

export function parseFxFromOnly(query: string, _legacyHint?: string): { amount: number; from: string } | null {
  const q = userQuery(query);
  const f = parseFrame(q);
  if (f.kind !== 'fx' || fxComplete(f.fx) || !f.fx?.from) return null;
  if (!/\b(convert|exchange|fx|rate|worth|how much)\b/i.test(q)) return null;
  return { amount: f.fx.amount, from: f.fx.from };
}

export function wantsLiveLookup(query: string, priorUser: string[] | string = []): boolean {
  const q = userQuery(query);
  if (looksLikeLiveFact(q)) return true;
  const prior = Array.isArray(priorUser) ? priorUser : [];
  const r = resolveLiveTurn(q, prior);
  return Boolean(
    (r.kind === 'quotes' && (r.tickers.length > 0 || r.subject.length >= 2)) ||
      (r.kind === 'fx' && r.fx) ||
      (r.kind === 'search' && r.query.length >= 12),
  );
}
