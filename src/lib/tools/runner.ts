import * as Network from 'expo-network';

import type { DeclarativeTool } from './types';

export type ToolRunResult = { ok: boolean; output: string; needsNetwork?: boolean };

export async function runDeclarativeTool(
  tool: DeclarativeTool,
  input: Record<string, unknown>,
): Promise<ToolRunResult> {
  if (tool.needsNetwork) {
    const state = await Network.getNetworkStateAsync();
    if (!state.isConnected) {
      return {
        ok: false,
        needsNetwork: true,
        output: `${tool.name} needs the internet. You're offline.`,
      };
    }
  }

  if (tool.action === 'template') {
    const text = (tool.params.template ?? '{{input}}').replaceAll('{{input}}', String(input.input ?? ''));
    return { ok: true, output: text };
  }

  if (tool.action === 'http') {
    const url = String(input.url ?? tool.params.url ?? '');
    let host = '';
    try {
      host = new URL(url).hostname;
    } catch {
      return { ok: false, output: 'Invalid URL' };
    }
    const allow = tool.params.domainAllowlist ?? [];
    if (allow.length && !allow.some((d) => host === d || host.endsWith(`.${d}`))) {
      return { ok: false, output: `Domain ${host} is not on this tool's allow-list.` };
    }
    const res = await fetch(url, { method: tool.params.method ?? 'GET' });
    const body = await res.text();
    return { ok: true, output: body.slice(0, 4000) };
  }

  if (tool.action === 'location') {
    const Location = await import('expo-location');
    const perm = await Location.requestForegroundPermissionsAsync();
    if (!perm.granted) return { ok: false, output: 'Location permission denied' };
    const pos = await Location.getCurrentPositionAsync({});
    return {
      ok: true,
      output: JSON.stringify({
        latitude: pos.coords.latitude,
        longitude: pos.coords.longitude,
        title: String(input.input ?? 'You are here'),
      }),
    };
  }

  return { ok: false, output: 'Unknown action' };
}
