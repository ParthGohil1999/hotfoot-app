/** Shared scoring for flows, recipes, and embed index text. */

export type CapabilityExample = { prompt: string; call?: string };

export type CapabilityScoreInput = {
  name: string;
  description: string;
  variables?: { name: string; description?: string }[];
  examples?: CapabilityExample[];
  triggers?: string[];
};

function tokens(s: string): string[] {
  return s
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2);
}

export function capabilityIndexText(cap: CapabilityScoreInput): string {
  const vars = (cap.variables ?? []).map((v) => `${v.name}: ${v.description ?? ''}`).join('\n');
  const examples = (cap.examples ?? []).map((e) => e.prompt).join('\n');
  const triggers = (cap.triggers ?? []).join(' ');
  return [cap.name.replace(/_/g, ' '), cap.description, vars, examples, triggers].filter(Boolean).join('\n');
}

/** Token overlap between user text and capability metadata. */
export function scoreCapability(cap: CapabilityScoreInput, text: string): number {
  const blob = tokens(
    `${cap.name.replace(/_/g, ' ')} ${cap.description} ${(cap.variables ?? []).map((v) => v.name).join(' ')} ${(cap.triggers ?? []).join(' ')} ${(cap.examples ?? []).map((e) => e.prompt).join(' ')}`,
  );
  const msg = new Set(tokens(text));
  let n = 0;
  for (const t of blob) if (msg.has(t)) n += 1;
  const nameToks = tokens(cap.name.replace(/_/g, ' ')).filter((w) => w !== 'filter' && w !== 'flow');
  if (nameToks.length && nameToks.every((w) => msg.has(w))) n += 4;
  return n;
}

export function scoreFlowLike(
  name: string,
  description: string,
  variables: { name: string }[],
  examples: CapabilityExample[] | undefined,
  text: string,
): number {
  return scoreCapability({ name, description, variables, examples }, text);
}

/** Best-matching example prompt, if any. */
export function matchExamplePrompt(
  examples: CapabilityExample[] | undefined,
  text: string,
): { prompt: string; score: number } | null {
  if (!examples?.length) return null;
  const q = text.trim().toLowerCase();
  if (!q) return null;
  let best: { prompt: string; score: number } | null = null;
  for (const ex of examples) {
    const p = (ex.prompt ?? '').trim();
    if (!p) continue;
    const pl = p.toLowerCase();
    if (pl === q || q.includes(pl) || pl.includes(q)) {
      return { prompt: p, score: 10 };
    }
    const exTok = new Set(tokens(p));
    const qTok = tokens(q);
    if (!exTok.size || !qTok.length) continue;
    let hit = 0;
    for (const w of qTok) if (exTok.has(w)) hit++;
    const ratio = hit / Math.max(qTok.length, exTok.size);
    if (ratio >= 0.55 && (!best || ratio > best.score)) {
      best = { prompt: p, score: ratio * 8 };
    }
  }
  return best;
}

export function hasExamplePrompts(examples?: CapabilityExample[]): boolean {
  return Boolean(examples?.some((e) => (e.prompt ?? '').trim().length > 0));
}

export const EMBED_DIRECT_MIN = 0.28;
export const EMBED_HIGH_MIN = 0.35;
