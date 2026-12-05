import type { DeclarativeTool, ToolHit, ToolStepResult } from '@/lib/tools/types';
import { isJsonToolResult, resultWidgetsForBody } from '@/lib/tools/fill';
import { parseFxFromOnly, userQuery } from '@/lib/tools/web-search';
import { isDegenerateText, isToolJunk } from '@/lib/inference/guardrails';
import type {
  CitationItem,
  CarouselItem,
  GeoMapData,
  LiveEnvelope,
  WeatherConditionCode,
  WeatherData,
  WidgetPayload,
} from '@/lib/widgets/kinds';
import { isWidgetPayload } from '@/lib/widgets/schema';

export type LocHow = 'gps' | 'ip' | 'named' | 'tool';

export function isLiveEnvelope(v: unknown): v is LiveEnvelope {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return false;
  const o = v as Record<string, unknown>;
  return o.v === 1 && typeof o.text === 'string';
}

export function parseLiveEnvelope(output: string): LiveEnvelope | null {
  try {
    const j = JSON.parse(output) as unknown;
    return isLiveEnvelope(j) ? j : null;
  } catch {
    return null;
  }
}

function extractHttpBody(output: string): string | null {
  try {
    const j = JSON.parse(output) as { body?: unknown };
    if (typeof j.body === 'string' && j.body.trim()) return j.body;
  } catch {
    /* plain */
  }
  return null;
}

const WTTR_CODE: Record<string, WeatherConditionCode> = {
  '113': 'clear',
  '116': 'partly-cloudy',
  '119': 'cloudy',
  '122': 'overcast',
  '143': 'fog',
  '176': 'drizzle',
  '263': 'drizzle',
  '266': 'drizzle',
  '296': 'rain',
  '302': 'rain',
  '308': 'heavy-rain',
  '389': 'thunderstorm',
  '200': 'thunderstorm',
  '338': 'snow',
  '230': 'sleet',
  '350': 'hail',
  '227': 'windy',
};

function mapCondition(code?: string, desc?: string): WeatherConditionCode {
  if (code && WTTR_CODE[code]) return WTTR_CODE[code];
  const d = (desc ?? '').toLowerCase();
  if (/thunder/.test(d)) return 'thunderstorm';
  if (/snow/.test(d)) return 'snow';
  if (/sleet/.test(d)) return 'sleet';
  if (/hail/.test(d)) return 'hail';
  if (/fog|mist/.test(d)) return 'fog';
  if (/heavy rain|torrential/.test(d)) return 'heavy-rain';
  if (/drizzle/.test(d)) return 'drizzle';
  if (/rain|shower/.test(d)) return 'rain';
  if (/overcast/.test(d)) return 'overcast';
  if (/cloud/.test(d)) return 'cloudy';
  if (/wind/.test(d)) return 'windy';
  if (/clear|sunny/.test(d)) return 'clear';
  return 'partly-cloudy';
}

function weekday(iso: string): string {
  const d = new Date(`${iso}T12:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso.slice(5);
  return d.toLocaleDateString(undefined, { weekday: 'short' });
}

export function weatherFromOutput(output: string, how: LocHow): WeatherData | null {
  const body = extractHttpBody(output) ?? output;
  try {
    const j = JSON.parse(body) as {
      current_condition?: {
        temp_C?: string;
        temp_F?: string;
        weatherCode?: string;
        weatherDesc?: { value: string }[];
        windspeedKmph?: string;
      }[];
      weather?: { date?: string; maxtempC?: string; mintempC?: string; hourly?: { weatherCode?: string; weatherDesc?: { value: string }[] }[] }[];
      nearest_area?: { areaName?: { value: string }[]; region?: { value: string }[]; country?: { value: string }[] }[];
    };
    const cur = j.current_condition?.[0];
    const area = j.nearest_area?.[0];
    if (cur?.temp_C != null) {
      const name = [area?.areaName?.[0]?.value, area?.region?.[0]?.value, area?.country?.[0]?.value]
        .filter(Boolean)
        .join(', ') || 'Nearby';
      const today = j.weather?.[0];
      const temp = Number(cur.temp_C);
      const forecast = (j.weather ?? []).slice(0, 5).map((day, i) => ({
        label: day.date ? weekday(day.date) : `D${i + 1}`,
        tempMin: Number(day.mintempC ?? temp),
        tempMax: Number(day.maxtempC ?? temp),
        conditionCode: mapCondition(day.hourly?.[4]?.weatherCode ?? cur.weatherCode, day.hourly?.[4]?.weatherDesc?.[0]?.value),
      }));
      return {
        location: { name },
        units: { temperature: 'celsius' },
        current: {
          temperature: temp,
          tempMin: Number(today?.mintempC ?? temp),
          tempMax: Number(today?.maxtempC ?? temp),
          conditionCode: mapCondition(cur.weatherCode, cur.weatherDesc?.[0]?.value),
          windSpeed: cur.windspeedKmph ? Number(cur.windspeedKmph) : undefined,
        },
        forecast: forecast.length ? forecast : undefined,
        time: { localTimeOfDay: new Date().getHours() / 24 },
        source: how === 'gps' || how === 'ip' || how === 'named' ? how : 'named',
      };
    }
    return null;
  } catch {
    /* not JSON */
  }
  if (/^\s*[{[]/.test(body) || /"hits"\s*:|"href"\s*:/.test(body)) return null;
  const line = body.replace(/\s+/g, ' ').trim();
  const hit = line.match(/^([A-Za-z][^:]{1,48}):\s*[^\d+-]*([+-]?\d+)\s*°\s*([CF])\b/i);
  if (!hit) return null;
  const temp = Number(hit[2]);
  const name = hit[1].trim();
  if (!plausiblePlace(name) || !Number.isFinite(temp)) return null;
  const fahrenheit = /^F$/i.test(hit[3] ?? '');
  return {
    location: { name },
    units: { temperature: fahrenheit ? 'fahrenheit' : 'celsius' },
    current: {
      temperature: temp,
      tempMin: temp,
      tempMax: temp,
      conditionCode: mapCondition(undefined, line),
    },
    time: { localTimeOfDay: new Date().getHours() / 24 },
    source: how === 'gps' || how === 'ip' || how === 'named' ? how : 'named',
  };
}

function plausiblePlace(name: string): boolean {
  const n = name.replace(/\s+/g, ' ').trim();
  if (n.length < 2 || n.length > 64) return false;
  if (/[{}"<]|https?:|hits|clopidogrel|tablet|stock/i.test(n)) return false;
  return /[A-Za-z]/.test(n);
}

/** Tavily (and similar) prose when there is no wttr JSON. */
export function weatherFromLiveText(text: string, how: LocHow): WeatherData | null {
  const t = text.replace(/\s+/g, ' ').trim();
  if (t.length < 8) return null;
  if (/\b(tablet|capsule|mg\b|medicine|clopidogrel|store (it|this)|reach of children)\b/i.test(t)) return null;
  if (!/\b(weather|forecast|raining|cloudy|sunny|overcast|humid)\b/i.test(t)) return null;
  const hit =
    t.match(/(\d{1,3}(?:\.\d)?)\s*°\s*([CF])\b/i) ||
    t.match(/(\d{1,3}(?:\.\d)?)\s*(?:degrees?\s*)?(fahrenheit|celsius)\b/i);
  if (!hit) return null;
  const temp = Number(hit[1]);
  if (!Number.isFinite(temp) || temp < -80 || temp > 140) return null;
  const fahrenheit = /F|fahrenheit/i.test(hit[2] ?? '');
  const place = t.match(/\bin\s+([A-Z][\w .,'-]{1,48}?)(?:\.|,| and | with |$)/);
  const name = place?.[1]?.replace(/\s+/g, ' ').trim() || 'Nearby';
  if (!plausiblePlace(name) && name !== 'Nearby') return null;
  return {
    location: { name },
    units: { temperature: fahrenheit ? 'fahrenheit' : 'celsius' },
    current: {
      temperature: temp,
      tempMin: temp,
      tempMax: temp,
      conditionCode: mapCondition(undefined, t),
    },
    time: { localTimeOfDay: new Date().getHours() / 24 },
    source: how === 'gps' || how === 'ip' || how === 'named' ? how : 'named',
  };
}

function geoFromOutput(output: string, title?: string): GeoMapData | null {
  try {
    const j = JSON.parse(output) as { latitude?: number; longitude?: number; title?: string };
    if (typeof j.latitude === 'number' && typeof j.longitude === 'number') {
      return {
        title: title || j.title || 'You are here',
        markers: [{ id: 'here', lat: j.latitude, lng: j.longitude, label: j.title || 'You' }],
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

function domainOf(href?: string): string | undefined {
  if (!href) return undefined;
  try {
    return new URL(href).hostname.replace(/^www\./, '');
  } catch {
    return undefined;
  }
}

function id(prefix: string, seed: string): string {
  return `${prefix}-${seed.replace(/[^a-z0-9]+/gi, '').slice(0, 18) || 'x'}`;
}

function htmlTitle(body: string): string | undefined {
  const t = body.match(/<title[^>]*>([^<]{2,90})/i)?.[1]?.replace(/\s+/g, ' ').trim();
  return t || undefined;
}

export function toolSummary(name: string, output: string, how?: LocHow): string {
  const env = parseLiveEnvelope(output);
  if (env?.text) return env.text.slice(0, 80);
  if (env?.fx) return `${env.fx.amount} ${env.fx.from} = ${env.fx.value} ${env.fx.to}`;
  if (env?.quotes?.length) {
    const q = env.quotes[0];
    return `${q.symbol} · ${q.price} ${q.currency}`;
  }
  if (env?.hits?.length) return `${env.hits.length} result${env.hits.length === 1 ? '' : 's'} · ${env.hits[0]?.title ?? ''}`;
  const weather = weatherFromOutput(output, how ?? 'tool');
  if (weather) {
    const u = weather.units.temperature === 'celsius' ? '°C' : '°F';
    const cond = weather.current.conditionCode.replace(/-/g, ' ');
    return `${Math.round(weather.current.temperature)}${u} · ${cond} in ${weather.location.name}`;
  }
  const geo = geoFromOutput(output);
  if (geo?.markers[0]) {
    const m = geo.markers[0];
    return `${m.label ?? 'Place'} · ${m.lat.toFixed(2)}, ${m.lng.toFixed(2)}`;
  }
  const body = extractHttpBody(output);
  const t = (body ?? output).replace(/\s+/g, ' ').trim();
  return t.slice(0, 80) || name;
}

export function toolIcon(name: string, def?: DeclarativeTool): ToolHit['icon'] {
  if (/weather/i.test(name)) return 'weather';
  if (/search/i.test(name)) return 'search';
  if (def?.steps.some((s) => s.action === 'location') || /map|location/i.test(name)) return 'pin';
  if (/mail|draft/i.test(name)) return 'mail';
  if (def?.steps.some((s) => s.action === 'http' || s.action === 'open_url')) return 'http';
  return 'tool';
}

export function widgetsFromTool(params: {
  name: string;
  output: string;
  args?: Record<string, unknown>;
  def?: DeclarativeTool;
  query: string;
  how?: LocHow;
}): { hit: ToolHit; widgets: WidgetPayload[] } {
  const { name, output, args, def, query, how } = params;
  const env = parseLiveEnvelope(output);
  const weatherTool = /weather/i.test(name) || how === 'gps' || how === 'ip' || how === 'named';
  const weather = weatherTool
    ? (weatherFromOutput(output, how ?? 'tool') ??
      (env?.text && !env.quotes?.length && !env.fx ? weatherFromLiveText(env.text, how ?? 'tool') : null))
    : null;
  const geo =
    def?.steps.some((s) => s.action === 'location') || /map|location/i.test(name)
      ? geoFromOutput(output, String(args?.title ?? ''))
      : null;
  let icon = toolIcon(name, def);
  if (env?.fx) icon = 'table';
  else if (env?.quotes?.length) icon = 'table';
  else if (env?.hits?.length) icon = 'search';
  else if (weather) icon = 'weather';
  else if (geo) icon = 'pin';
  const summary = toolSummary(name, output, how);
  const hit: ToolHit = {
    name,
    output,
    summary,
    params: args && Object.keys(args).length ? args : undefined,
    icon,
    steps: undefined,
  };
  const widgets: WidgetPayload[] = [];
  if (weather) {
    widgets.push({ kind: 'weather', id: id('weather', weather.location.name), data: weather });
  }
  if (geo) widgets.push({ kind: 'geoMap', id: id('map', geo.title ?? 'here'), data: geo });

  if (env?.fx) {
    widgets.push({
      kind: 'stats',
      id: id('fx', `${env.fx.from}${env.fx.to}`),
      data: {
        label: `${env.fx.amount} ${env.fx.from}`,
        value: `${env.fx.value} ${env.fx.to}`,
        hint: env.fx.date,
      },
    });
    widgets.push({
      kind: 'dataTable',
      id: id('fxtable', `${env.fx.from}${env.fx.to}`),
      data: {
        title: 'Exchange rate',
        columns: [
          { key: 'pair', label: 'Pair' },
          { key: 'amount', label: 'Amount', align: 'right' },
          { key: 'rate', label: 'Value', align: 'right' },
        ],
        data: [
          {
            id: 'row-1',
            pair: `${env.fx.from}/${env.fx.to}`,
            amount: env.fx.amount,
            rate: env.fx.value,
          },
        ],
      },
    });
  }
  if (env?.quotes?.length) {
    const one = env.quotes[0];
    if (one) {
      const delta =
        one.change != null
          ? `${one.change >= 0 ? '+' : ''}${one.change.toFixed(2)}${one.changePct != null ? ` (${one.changePct.toFixed(2)}%)` : ''}`
          : undefined;
      widgets.push({
        kind: 'stats',
        id: id('quote', one.symbol),
        data: {
          label: one.name ? `${one.name} (${one.symbol})` : one.symbol,
          value: `${one.price} ${one.currency}`,
          hint: delta,
        },
      });
    }
    widgets.push({
      kind: 'dataTable',
      id: id('quotes', env.quotes.map((q) => q.symbol).join('')),
      data: {
        title: env.quotes.length > 1 ? 'Quotes' : 'Quote',
        columns: [
          { key: 'symbol', label: 'Symbol' },
          { key: 'price', label: 'Price', align: 'right' },
          { key: 'change', label: 'Change', align: 'right' },
        ],
        data: env.quotes.map((q) => ({
          id: q.symbol,
          symbol: q.symbol,
          price: `${q.price} ${q.currency}`,
          change:
            q.change != null
              ? `${q.change >= 0 ? '+' : ''}${q.change.toFixed(2)}`
              : '—',
        })),
      },
    });
  }
  if (env?.hits?.length) {
    const items: CarouselItem[] = env.hits.slice(0, 8).map((h) => ({
      id: h.id,
      name: h.title,
      subtitle: h.snippet ?? h.domain,
      href: h.href,
    }));
    const pictured = items.filter((it) => it.image);
    if (pictured.length > 1) {
      widgets.push({ kind: 'itemCarousel', id: id('car', query), data: { title: 'Results', items: pictured } });
    }
    const cites: CitationItem[] = env.hits
      .filter((h) => h.href)
      .map((h) => ({
        id: h.id,
        href: h.href as string,
        title: h.title,
        snippet: h.snippet,
        domain: h.domain ?? domainOf(h.href),
      }));
    if (cites.length) {
      widgets.push({
        kind: 'citation',
        id: id('cite', query),
        data: { variant: cites.length > 1 ? 'stacked' : 'default', items: cites },
      });
    }
  }

  const urlArg = String(args?.url ?? '').trim();
  const opened = output.match(/^Opened\s+(https?:\S+)/i)?.[1];
  const href = urlArg.startsWith('http') ? urlArg : opened;
  if (href?.startsWith('http') && !widgets.some((w) => w.kind === 'linkPreview' && w.data.href === href)) {
    const body = extractHttpBody(output) ?? '';
    widgets.push({
      kind: 'linkPreview',
      id: id('lp', href),
      data: {
        href,
        title: htmlTitle(body) || name,
        description: body && !body.trim().startsWith('<') && !body.trim().startsWith('{') ? body.slice(0, 160) : undefined,
        domain: domainOf(href),
      },
    });
  }

  // Skip generic JSON tables when a rich widget already covers the result (weather,
  // quotes, FX, citations). Raw wttr/Tavily JSON otherwise becomes `[object Object]`.
  const hasRichWidget = widgets.some((w) =>
    w.kind === 'weather' ||
    w.kind === 'stats' ||
    w.kind === 'citation' ||
    w.kind === 'itemCarousel' ||
    w.kind === 'geoMap' ||
    w.kind === 'linkPreview',
  );
  if (
    def &&
    !hasRichWidget &&
    !weatherTool &&
    (def.steps.some((s) => s.action === 'http') || isJsonToolResult(output))
  ) {
    for (const w of resultWidgetsForBody(def, output)) {
      if (!widgets.some((x) => x.id === w.id)) widgets.push(w);
    }
  }

  return { hit, widgets: widgets.filter(isWidgetPayload) };
}

function extractFence(text: string): { language?: string; code: string } | null {
  const m = text.match(/```([\w.+-]*)\n([\s\S]*?)```/);
  if (!m?.[2]?.trim()) return null;
  const code = m[2].replace(/\n$/, '');
  if (/BEGIN_OF_TASK|End_of_task|Please provide your response without/i.test(code)) return null;
  if (isDegenerateText(code) || isToolJunk(code)) return null;
  if (/^\s*[{[][\s,]*[}\]]\s*$/.test(code)) return null;
  return { language: m[1] || undefined, code };
}

function extractCommand(text: string): string | null {
  const run = text.match(/\b(?:run|execute)\s+`([^`]+)`/i);
  if (run?.[1]) return run[1].trim();
  const sh = text.match(/\$\s*([a-z][\w.-]*(?:\s+[^\n]{0,80})?)/i);
  if (/\b(terminal|shell|bash|zsh|command line)\b/i.test(text) && sh?.[1]) return sh[1].trim();
  return null;
}

function parseEmailDraft(text: string): WidgetPayload | null {
  if (!wantsEmailDraft(text)) return null;
  const addr = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i);
  const about = text.match(/\b(?:about|subject|re:?)\s+(.+)$/im);
  const to = addr ? [addr[0]] : [];
  const subject = about?.[1]?.replace(/\s+/g, ' ').trim().slice(0, 80) || 'Draft';
  const idea = userQuery(text).replace(/\s+/g, ' ').trim();
  return {
    kind: 'messageDraft',
    id: id('mail', `${subject}-${Date.now()}`),
    data: {
      channel: 'email',
      to,
      subject,
      body: `Hi${to.length ? '' : ''},\n\n${idea || '…'}\n\nThanks`,
    },
  };
}

/** User wants to compose email in chat (not an HTTP/MCP todo tool). */
export function wantsEmailDraft(text: string): boolean {
  const q = userQuery(text) || text.trim();
  if (!q) return false;
  return (
    /\b(draft|write|compose)\b.+\b(email|e-mail|mail)\b/i.test(q) ||
    /\bdraft\s+a\s+mail\b/i.test(q) ||
    /\bdraft\s+mail\b/i.test(q) ||
    /\bgmail\b.+\bdraft\b/i.test(q) ||
    /\bdraft\b.+\bgmail\b/i.test(q) ||
    /\bmail for me\b/i.test(q) ||
    /\bplease draft\b.+\bmail\b/i.test(q)
  );
}

export function emailDraftWidget(text: string): WidgetPayload | null {
  return parseEmailDraft(text);
}

function parsePlan(text: string): WidgetPayload | null {
  if (
    !/\b(step by step|make a plan|implementation plan|how (do|can) i|set up|implement)\b/i.test(text)
  ) {
    return null;
  }
  const goal = userQuery(text).slice(0, 140);
  return {
    kind: 'plan',
    id: id('plan', goal),
    data: {
      title: 'Plan',
      description: goal,
      todos: [
        { id: '1', label: 'Clarify the goal', status: 'completed', description: goal },
        { id: '2', label: 'Do the main work', status: 'in_progress' },
        { id: '3', label: 'Check the result', status: 'pending' },
      ],
    },
  };
}

export function widgetsFromTurn(params: {
  query: string;
  final: string;
  already: WidgetPayload[];
}): WidgetPayload[] {
  const q = userQuery(params.query);
  const out: WidgetPayload[] = [];
  const has = (kind: WidgetPayload['kind']) =>
    params.already.some((w) => w.kind === kind) || out.some((w) => w.kind === kind);

  if (!has('codeBlock') && !isDegenerateText(params.final) && !isToolJunk(params.final)) {
    const fence = extractFence(params.final);
    if (fence && fence.code.length > 8 && fence.code.length < 8000 && !/^\s*[\[{]/.test(fence.code.trim())) {
      out.push({
        kind: 'codeBlock',
        id: id('code', fence.language ?? 'txt'),
        data: { code: fence.code, language: fence.language },
      });
    }
  }

  if (!has('terminal')) {
    const cmd = extractCommand(q);
    if (cmd) {
      out.push({
        kind: 'terminal',
        id: id('term', cmd),
        data: { command: cmd, stdout: 'Not run on this phone. Copy the command instead.', exitCode: 0 },
      });
    }
  }

  if (!has('messageDraft')) {
    const draft = parseEmailDraft(q);
    if (draft) out.push(draft);
  }

  if (!has('plan')) {
    const plan = parsePlan(q);
    if (plan) out.push(plan);
  }

  if (!has('weather') && /\bweather\b/i.test(q) && !/\bin\s+[A-Z]/i.test(q) && !/\bnearby|near me\b/i.test(q)) {
    out.push({
      kind: 'questionFlow',
      id: 'qf-city',
      data: {
        title: 'Which city?',
        description: 'Pick a city for the weather, or type one in chat.',
        options: [
          { id: 'mumbai', label: 'Mumbai' },
          { id: 'delhi', label: 'Delhi' },
          { id: 'london', label: 'London' },
          { id: 'san-francisco', label: 'San Francisco' },
        ],
      },
    });
  }

  if (!has('stats') && !has('optionList')) {
    const partial = parseFxFromOnly(q);
    if (partial) {
      const targets = ['INR', 'EUR', 'GBP', 'JPY', 'USD'].filter((c) => c !== partial.from);
      out.push({
        kind: 'optionList',
        id: id('fxopt', partial.from),
        data: {
          title: `Convert ${partial.amount} ${partial.from} to?`,
          options: targets.map((c) => ({
            id: c.toLowerCase(),
            label: c,
            value: `Convert ${partial.amount} ${partial.from} to ${c}`,
          })),
        },
      });
    }
  }

  return out.filter(isWidgetPayload);
}

export function withHitSteps(hit: ToolHit, steps?: ToolStepResult[]): ToolHit {
  return steps?.length ? { ...hit, steps } : hit;
}
