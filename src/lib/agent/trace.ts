import type { ToolHit } from '@/lib/tools/types';
import type { CitationItem, WidgetPayload } from '@/lib/widgets/kinds';
import { parseLiveEnvelope } from '@/lib/widgets/adapt';

export type ThinkNote = { title: string; detail?: string };

export type TraceStep =
  | {
      id: string;
      kind: 'think';
      title: string;
      detail?: string;
    }
  | {
      id: string;
      kind: 'search' | 'tool';
      title: string;
      detail?: string;
      host?: string;
      href?: string;
      hit: ToolHit;
      cites: CitationItem[];
    };

export function citesFromWidgets(widgets?: WidgetPayload[]): CitationItem[] {
  const out: CitationItem[] = [];
  for (const w of widgets ?? []) {
    if (w.kind !== 'citation') continue;
    out.push(...w.data.items);
  }
  return out;
}

function prettyTool(name: string): string {
  if (name === 'web_search') return 'Searching the web';
  return name.replace(/_/g, ' ');
}

function firstSentence(text: string, n = 52): string {
  const t = text.replace(/\s+/g, ' ').trim();
  if (!t) return 'Reasoning';
  const cut = t.split(/(?<=[.!?])\s/)[0] ?? t;
  return cut.length > n ? `${cut.slice(0, n - 1)}…` : cut;
}

function hostOfHit(hit: ToolHit, cites: CitationItem[]): string | undefined {
  const env = parseLiveEnvelope(hit.output);
  return env?.hits?.[0]?.domain ?? cites[0]?.domain;
}

/** Timeline for the Thinking drawer — tools, live search, then any model notes. */
export function buildTrace(params: {
  tools?: ToolHit[];
  widgets?: WidgetPayload[];
  notes?: ThinkNote[];
}): TraceStep[] {
  const steps: TraceStep[] = [];
  const widgetCites = citesFromWidgets(params.widgets);
  for (let i = 0; i < (params.tools ?? []).length; i++) {
    const hit = params.tools![i];
    const env = parseLiveEnvelope(hit.output);
    const cites: CitationItem[] =
      env?.hits
        ?.filter((h) => h.href)
        .map((h) => ({
          id: h.id,
          href: h.href as string,
          title: h.title,
          snippet: h.snippet,
          domain: h.domain,
        })) ?? (i === 0 ? widgetCites : []);
    const search = hit.icon === 'search' || hit.name === 'web_search' || /search/i.test(hit.name);
    const host = hostOfHit(hit, cites);
    const q = typeof hit.params?.query === 'string' ? hit.params.query.trim() : '';
    steps.push({
      id: `tool-${i}`,
      kind: search ? 'search' : 'tool',
      title: search ? (host ? `Searching ${host}` : prettyTool(hit.name)) : prettyTool(hit.name),
      detail: env?.text || hit.summary || q || undefined,
      host,
      href: cites[0]?.href,
      hit,
      cites,
    });
  }
  for (let i = 0; i < (params.notes ?? []).length; i++) {
    const note = params.notes![i];
    const title = note.title.trim() || firstSentence(note.detail ?? '');
    if (!title && !note.detail) continue;
    steps.push({
      id: `think-${i}`,
      kind: 'think',
      title,
      detail: note.detail?.trim() || undefined,
    });
  }
  return steps;
}

export function workedLabel(sec?: number, streaming?: boolean): string {
  if (streaming) return 'Working';
  if (sec == null) return 'Worked';
  const n = Math.max(1, Math.round(sec));
  return `Worked for ${n}s`;
}
