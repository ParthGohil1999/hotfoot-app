import { getInferenceEngine } from '@/lib/inference';
import { stripThink } from '@/lib/inference/guardrails';
import * as Linking from 'expo-linking';
import { Share } from 'react-native';
import type { FlowDefinition } from '@/lib/flows/schema';
import { interpolateFlow, MAX_FLOW_BLOCKS } from '@/lib/flows/schema';
import { tryGps } from '@/lib/tools/gps';
import { liveLookup } from '@/lib/tools/web-search';

export type FlowRunResult = { ok: boolean; output: string; steps: { kind: string; ok: boolean; output: string }[] };

function stripHtml(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export async function runFlow(
  flow: FlowDefinition,
  args: Record<string, unknown>,
  opts?: { maxLlmTokens?: number },
): Promise<FlowRunResult> {
  const vars: Record<string, string> = {};
  for (const v of flow.variables) {
    const fromArg = args[v.name];
    vars[v.name] =
      fromArg != null && String(fromArg).trim()
        ? String(fromArg).trim()
        : (v.defaultValue ?? '');
  }
  const steps: FlowRunResult['steps'] = [];
  let last = '';
  const blocks = flow.blocks.slice(0, MAX_FLOW_BLOCKS);

  for (const block of blocks) {
    const cfg = block.config;
    try {
      if (block.kind === 'http') {
        const url = interpolateFlow(cfg.url ?? '', vars);
        const method = (cfg.method ?? 'GET').toUpperCase();
        const headers: Record<string, string> = {};
        if (cfg.headers) {
          try {
            Object.assign(headers, JSON.parse(interpolateFlow(cfg.headers, vars)));
          } catch {
            /* ignore bad headers json */
          }
        }
        const init: RequestInit = { method, headers };
        if (method !== 'GET' && cfg.body) {
          init.body = interpolateFlow(cfg.body, vars);
          headers['Content-Type'] = headers['Content-Type'] ?? 'application/json';
        }
        const res = await fetch(url, init);
        const text = await res.text();
        last = text;
        if (cfg.resultVar) vars[cfg.resultVar] = text;
        steps.push({ kind: 'http', ok: res.ok, output: text.slice(0, 4000) });
        continue;
      }
      if (block.kind === 'web_search') {
        const query = interpolateFlow(cfg.query ?? vars.input ?? '', vars);
        const out = await liveLookup(query, []);
        last = out.output;
        if (cfg.resultVar) vars[cfg.resultVar] = out.output;
        steps.push({ kind: 'web_search', ok: out.ok, output: out.output.slice(0, 4000) });
        continue;
      }
      if (block.kind === 'scrape') {
        const url = interpolateFlow(cfg.url ?? '', vars);
        const res = await fetch(url, {
          headers: {
            Accept: 'text/html',
            'User-Agent': 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148',
          },
        });
        const html = await res.text();
        const text = stripHtml(html);
        last = text;
        if (cfg.resultVar) vars[cfg.resultVar] = text.slice(0, 8000);
        steps.push({ kind: 'scrape', ok: res.ok, output: text.slice(0, 4000) });
        continue;
      }
      if (block.kind === 'location') {
        const gps = await tryGps();
        const out = gps ? JSON.stringify(gps) : '{}';
        last = out;
        if (cfg.resultVar) vars[cfg.resultVar] = out;
        steps.push({ kind: 'location', ok: Boolean(gps), output: out });
        continue;
      }
      if (block.kind === 'template') {
        const text = interpolateFlow(cfg.text ?? cfg.template ?? '', vars);
        last = text;
        if (cfg.resultVar) vars[cfg.resultVar] = text;
        steps.push({ kind: 'template', ok: true, output: text });
        continue;
      }
      if (block.kind === 'llm') {
        const engine = getInferenceEngine();
        const instructions = interpolateFlow(cfg.instructions ?? '', vars);
        const result = await engine.complete({
          messages: [
            { role: 'system', content: 'Follow the instructions exactly. Reply in plain text only.' },
            { role: 'user', content: instructions },
          ],
          options: {
            temperature: 0.4,
            topP: 0.9,
            maxTokens: opts?.maxLlmTokens ?? 512,
            repetitionPenalty: 1.15,
            contextStrategy: 'sliding',
          },
        });
        const text = result.success ? stripThink(result.response ?? '') : (result.error ?? 'LLM step failed');
        last = text;
        if (cfg.resultVar) vars[cfg.resultVar] = text;
        steps.push({ kind: 'llm', ok: result.success, output: text.slice(0, 4000) });
        continue;
      }
      if (block.kind === 'open_url') {
        const url = interpolateFlow(cfg.url ?? '', vars).trim();
        if (!url) {
          steps.push({ kind: 'open_url', ok: false, output: 'No URL' });
          return { ok: false, output: 'No URL', steps };
        }
        await Linking.openURL(url);
        last = `Opened ${url}`;
        if (cfg.resultVar) vars[cfg.resultVar] = last;
        steps.push({ kind: 'open_url', ok: true, output: last });
        continue;
      }
      if (block.kind === 'share') {
        const message = interpolateFlow(cfg.text ?? cfg.url ?? '', vars);
        await Share.share({ message });
        last = 'Share sheet opened';
        if (cfg.resultVar) vars[cfg.resultVar] = last;
        steps.push({ kind: 'share', ok: true, output: last });
        continue;
      }
      if (block.kind === 'clipboard') {
        const Clipboard = await import('@react-native-clipboard/clipboard');
        const text = interpolateFlow(cfg.text ?? '', vars);
        Clipboard.default.setString(text);
        last = 'Copied to clipboard';
        if (cfg.resultVar) vars[cfg.resultVar] = last;
        steps.push({ kind: 'clipboard', ok: true, output: last });
        continue;
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      steps.push({ kind: block.kind, ok: false, output: msg });
      return { ok: false, output: msg, steps };
    }
  }

  return { ok: true, output: last, steps };
}
