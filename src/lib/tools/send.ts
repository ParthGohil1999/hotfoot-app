import { tryGps, wttrGpsCity } from '@/lib/tools/gps';
import { fillMustache, hostOfUrl } from '@/lib/tools/interpolate';
import { runDeclarativeTool } from '@/lib/tools/runner';
import type { DeclarativeTool } from '@/lib/tools/types';

export type SendResult = {
  ok: boolean;
  status: number;
  ms: number;
  body: string;
};

export async function sendToolRequest(
  tool: DeclarativeTool,
  values: Record<string, string>,
): Promise<SendResult> {
  const filled: Record<string, string> = { ...values };
  if (tool.id === 'builtin-weather' || tool.name === 'get_weather') {
    if (!String(filled.city ?? '').trim()) {
      const gps = await tryGps();
      if (gps) filled.city = wttrGpsCity(gps);
    }
  }
  const input: Record<string, unknown> = { ...filled };

  const http = tool.steps.find((s) => s.action === 'http');
  if (http) {
    const started = Date.now();
    const url = fillMustache(http.args.url ?? '', filled);
    const method = (http.args.method || 'GET').toUpperCase();
    const host = hostOfUrl(url);
    const allow = tool.domainAllowlist ?? [];
    if (allow.length && host && !allow.some((d) => host === d || host.endsWith(`.${d}`))) {
      return { ok: false, status: 0, ms: Date.now() - started, body: `Domain ${host} is not allowed.` };
    }
    let headers: Record<string, string> = {};
    if (http.args.headers) {
      try {
        headers = JSON.parse(fillMustache(http.args.headers, filled)) as Record<string, string>;
      } catch {
        headers = {};
      }
    }
    const body = method === 'GET' || method === 'HEAD' ? undefined : fillMustache(http.args.body ?? '', filled);
    const res = await fetch(url, { method, headers, body });
    const text = await res.text();
    return {
      ok: res.ok,
      status: res.status,
      ms: Date.now() - started,
      body: text.slice(0, 12_000),
    };
  }

  const started = Date.now();
  const ran = await runDeclarativeTool(tool, input);
  return {
    ok: ran.ok,
    status: ran.ok ? 200 : 1,
    ms: Date.now() - started,
    body: ran.output.slice(0, 12_000),
  };
}
