export async function isOnline(): Promise<boolean> {
  try {
    const Network = await import('expo-network');
    const state = await Network.getNetworkStateAsync();
    return Boolean(state.isConnected);
  } catch {
    return true;
  }
}

export async function waitForNetwork(opts?: {
  timeoutMs?: number;
  pollMs?: number;
  signal?: AbortSignal;
}): Promise<boolean> {
  const timeoutMs = opts?.timeoutMs ?? 120_000;
  const pollMs = opts?.pollMs ?? 2000;
  const started = Date.now();
  while (Date.now() - started < timeoutMs) {
    if (opts?.signal?.aborted) return false;
    if (await isOnline()) return true;
    await new Promise((r) => setTimeout(r, pollMs));
  }
  return false;
}

export const NETWORK_PROMPT_MESSAGE =
  'This needs the internet. Turn on Wi‑Fi or mobile data, then tap Retry.';

/** Tool / search output that means the device was offline. */
export function isOfflineToolOutput(output: string): boolean {
  return /\bneeds the internet\b|You're offline/i.test(output ?? '');
}

/** Live search blocked until the user configures an API key (or similar). */
export function isWebSetupOutput(output: string): boolean {
  return /Tavily API key|rejected the API key|Paste it in Settings/i.test(output ?? '');
}

export function toolNeedsNetwork(ran: { needsNetwork?: boolean; output: string }): boolean {
  return Boolean(ran.needsNetwork) || isOfflineToolOutput(ran.output);
}
