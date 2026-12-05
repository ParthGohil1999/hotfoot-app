import { Alert, Share } from 'react-native';
import * as Linking from 'expo-linking';
import { File } from 'expo-file-system';

import { impact } from '@/lib/haptics';
import { ChatModelNeedError } from '@/lib/models/load';
import { runEtVisionTool } from '@/lib/et/vision';
import { evalIf, interpolate, stringify } from '@/lib/tools/chain';
import type { DeclarativeTool, ToolAction, ToolRunResult, ToolStepResult } from '@/lib/tools/types';

export type RunCtx = {
  imagePath?: string;
  filePath?: string;
  /** Raw current user utterance. Live lookup classifies this, not model tool args. */
  userText?: string;
  priorUser?: string[];
  /** When set, web search uses this string as-is (vision-anchored lookup). */
  searchQuery?: string;
};

function asRecord(output: string): Record<string, unknown> {
  try {
    const v = JSON.parse(output) as unknown;
    if (v && typeof v === 'object' && !Array.isArray(v)) return v as Record<string, unknown>;
  } catch {
    /* plain string */
  }
  return { output, body: output };
}

async function hostOf(url: string): Promise<string | null> {
  try {
    return new URL(url).hostname;
  } catch {
    return null;
  }
}

async function ensureOnline(tool: DeclarativeTool): Promise<string | null> {
  if (!tool.needsNetwork && !tool.steps.some((s) => s.action === 'http' || s.action === 'web_search')) {
    return null;
  }
  try {
    const Network = await import('expo-network');
    const state = await Network.getNetworkStateAsync();
    if (!state.isConnected) return `${tool.name} needs the internet. You're offline.`;
  } catch {
    /* still try */
  }
  return null;
}

function etOrNeed(
  need: 'ocr' | 'classify' | 'detect' | 't2i',
  ran: { ok: boolean; output: string },
): { ok: boolean; output: string } {
  if (!ran.ok && /no .+ model installed/i.test(ran.output)) {
    throw new ChatModelNeedError(need);
  }
  return ran;
}

async function runAction(
  action: ToolAction,
  args: Record<string, string>,
  tool: DeclarativeTool,
  extra: RunCtx,
): Promise<{ ok: boolean; output: string }> {
  if (action === 'location') {
    const Location = await import('expo-location');
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return { ok: false, output: 'Location permission denied' };
    const pos = await Location.getCurrentPositionAsync({});
    return {
      ok: true,
      output: JSON.stringify({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        title: args.title || 'You are here',
      }),
    };
  }

  if (action === 'open_url') {
    const url = args.url?.trim();
    if (!url) return { ok: false, output: 'No URL' };
    await Linking.openURL(url);
    return { ok: true, output: `Opened ${url}` };
  }

  if (action === 'share') {
    const message = args.text || args.url || '';
    await Share.share({ message });
    return { ok: true, output: 'Share sheet opened' };
  }

  if (action === 'clipboard') {
    const Clipboard = await import('@react-native-clipboard/clipboard');
    Clipboard.default.setString(args.text ?? '');
    return { ok: true, output: 'Copied to clipboard' };
  }

  if (action === 'haptics') {
    impact('medium');
    return { ok: true, output: 'Haptic tap' };
  }

  if (action === 'notify') {
    Alert.alert(args.title || tool.name, args.text || '');
    return { ok: true, output: `Alerted: ${args.text || args.title || tool.name}` };
  }

  if (action === 'read_file') {
    const uri = args.path || extra.filePath || '';
    if (!uri) return { ok: false, output: 'No file path' };
    try {
      const text = await new File(uri).text();
      return { ok: true, output: text.slice(0, 8000) };
    } catch (e) {
      return { ok: false, output: e instanceof Error ? e.message : 'Could not read file' };
    }
  }

  if (action === 'use_photo') {
    const image = args.image || extra.imagePath || '';
    if (!image) return { ok: false, output: 'No photo' };
    return { ok: true, output: JSON.stringify({ image }) };
  }

  if (action === 'http') {
    const url = args.url?.trim();
    if (!url) return { ok: false, output: 'No URL' };
    const host = await hostOf(url);
    if (!host) return { ok: false, output: 'Invalid URL' };
    const allow = tool.domainAllowlist ?? [];
    if (allow.length && !allow.some((d) => host === d || host.endsWith(`.${d}`))) {
      return { ok: false, output: `Domain ${host} is not on this tool's allow-list.` };
    }
    const method = (args.method || 'GET').toUpperCase();
    let headers: Record<string, string> = {};
    if (args.headers) {
      try {
        headers = JSON.parse(args.headers) as Record<string, string>;
      } catch {
        /* ignore */
      }
    }
    const res = await fetch(url, {
      method,
      headers,
      body: method === 'GET' || method === 'HEAD' ? undefined : args.body,
    });
    const body = await res.text();
    const cap = /wttr\.in/i.test(url) ? 80_000 : 12_000;
    return {
      ok: res.ok,
      output: JSON.stringify({ status: res.status, body: body.slice(0, cap) }),
    };
  }

  if (action === 'web_search') {
    const { liveLookup, userQuery } = await import('@/lib/tools/web-search');
    const verbatim = extra.searchQuery?.trim();
    if (verbatim) return liveLookup(verbatim, extra.priorUser ?? [], { verbatim: true });
    const q = userQuery(extra.userText || args.query || args.q || args.input || '');
    return liveLookup(q, extra.priorUser ?? []);
  }

  if (action === 'et_ocr') {
    return etOrNeed('ocr', await runEtVisionTool('ocr_image', { image: args.image || extra.imagePath, language: args.language }));
  }
  if (action === 'et_classify') {
    return etOrNeed('classify', await runEtVisionTool('classify_image', { image: args.image || extra.imagePath }));
  }
  if (action === 'et_detect') {
    return etOrNeed('detect', await runEtVisionTool('detect_objects', { image: args.image || extra.imagePath }));
  }
  if (action === 'et_t2i') {
    return etOrNeed('t2i', await runEtVisionTool('generate_image', { input: args.input || args.prompt || args.text }));
  }

  if (action === 'template') {
    return { ok: true, output: args.text ?? '' };
  }

  return { ok: false, output: `Unknown action ${action}` };
}

export async function runDeclarativeTool(
  tool: DeclarativeTool,
  input: Record<string, unknown>,
  extra: RunCtx = {},
): Promise<ToolRunResult> {
  const offline = await ensureOnline(tool);
  if (offline) return { ok: false, output: offline, needsNetwork: true, steps: [] };

  const stepsOut: ToolStepResult[] = [];
  const ctx = { input, steps: [] as Record<string, unknown>[] };
  let last = '';
  let ok = true;

  for (const step of tool.steps.slice(0, 5)) {
    const args: Record<string, string> = {};
    for (const [k, v] of Object.entries(step.args ?? {})) {
      args[k] = interpolate(String(v), ctx);
    }
    if (!evalIf(step.if, ctx)) {
      stepsOut.push({ action: step.action, ok: true, skipped: true, output: 'Skipped' });
      ctx.steps.push({ skipped: true });
      continue;
    }
    const ran = await runAction(step.action, args, tool, extra);
    last = ran.output;
    ok = ok && ran.ok;
    stepsOut.push({ action: step.action, ok: ran.ok, output: ran.output });
    ctx.steps.push(asRecord(ran.output));
    if (!ran.ok) break;
  }

  if (!tool.steps.length) {
    return { ok: false, output: 'This tool has no steps.', steps: [] };
  }

  return { ok, output: last || stringify(ctx.steps.at(-1)), steps: stepsOut };
}
