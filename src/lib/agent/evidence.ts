import type { RagChunk } from '@/lib/inference/grounding';
import { isOnline, isOfflineToolOutput, isWebSetupOutput } from '@/lib/agent/network';
import { userQuery } from '@/lib/tools/live-slots';
import type { DeclarativeTool } from '@/lib/tools/types';

export type EvidenceChunk = {
  text: string;
  source: 'rag' | 'web' | 'tool' | 'file';
  score: number;
};

export type EvidenceMissReason = 'tools_off' | 'no_web_tool' | 'setup' | 'empty';

export type EvidencePack = {
  chunks: EvidenceChunk[];
  hasAnswer: boolean;
  query: string;
  needsNetwork?: boolean;
  missReason?: EvidenceMissReason;
  /** User-facing setup hint (e.g. missing Tavily key). */
  setupHint?: string;
};

export type GatherEvidenceOpts = {
  query: string;
  ragHits?: RagChunk[];
  webTool?: DeclarativeTool;
  toolsEnabled: boolean;
  priorUser?: string[];
  requireWeb?: boolean;
  runWebSearch?: (query: string) => Promise<string | null>;
  unattended?: boolean;
};

const SCORE_MIN = 0.38;
const OVERLAP_MIN = 0.25;
const MAX_WORDS = 300;

function tokenSet(text: string): Set<string> {
  return new Set(
    (text ?? '')
      .toLowerCase()
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2),
  );
}

export function lexicalOverlap(query: string, chunk: string): number {
  const qTokens = tokenSet(query);
  if (!qTokens.size) return 0;
  const cTokens = tokenSet(chunk);
  let hit = 0;
  for (const w of qTokens) {
    if (cTokens.has(w)) hit++;
  }
  return hit / qTokens.size;
}

/** RAG chat rows look like `[2026-08-23 16:35] You: …` — not valid factual evidence. */
export function isChatEchoChunk(text: string, query?: string): boolean {
  const t = (text ?? '').trim();
  if (!/^\[\d{4}-\d{2}-\d{2}[^\]]*\]\s+You:/i.test(t)) return false;
  if (!query?.trim()) return true;
  const body = t.replace(/^\[[^\]]+\]\s+You:\s*/i, '').trim();
  if (!body) return true;
  return lexicalOverlap(query, body) >= 0.45;
}

const REFUSAL_SNIPPETS =
  /I don't have that information|I can only answer from what I know|I'm not sure — I don't have context|I couldn't find that in our conversation|Search came back empty/i;

/** Prior chat rows / refusals stored in RAG — not encyclopedic evidence. */
export function isWeakRagChunk(text: string, query?: string): boolean {
  const body = stripChatStamp(text);
  if (!body) return true;
  if (isChatEchoChunk(text, query)) return true;
  if (REFUSAL_SNIPPETS.test(body)) return true;
  return false;
}

/** Remove RAG ingest prefix from chat history rows. */
export function stripChatStamp(text: string): string {
  return (text ?? '').replace(/^\[\d{4}-\d{2}-\d{2}[^\]]*\]\s+(?:You|Wingman):\s*/i, '').trim();
}

function filterRagEchoes(query: string, chunks: EvidenceChunk[]): EvidenceChunk[] {
  return chunks.filter((c) => c.source !== 'rag' || !isWeakRagChunk(c.text, query));
}

function trimWords(text: string, maxWords = MAX_WORDS): string {
  const words = (text ?? '').trim().split(/\s+/);
  if (words.length <= maxWords) return words.join(' ');
  return `${words.slice(0, maxWords).join(' ')}…`;
}

export function rerankRagHits(query: string, hits: RagChunk[]): EvidenceChunk[] {
  return hits
    .filter((h) => !isWeakRagChunk(h.content, query))
    .map((h) => {
      const overlap = lexicalOverlap(query, h.content);
      const score = h.score + overlap * 0.15;
      return { text: trimWords(h.content), source: 'rag' as const, score, overlap };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 2)
    .map(({ text, source, score }) => ({ text, source, score }));
}

export function scoreEvidencePack(query: string, chunks: EvidenceChunk[]): boolean {
  const usable = filterRagEchoes(query, chunks);
  if (!usable.length) return false;
  const top = usable[0]!;
  if (isWeakRagChunk(top.text, query)) return false;
  const overlap = lexicalOverlap(query, top.text);
  return top.score >= SCORE_MIN && overlap >= OVERLAP_MIN;
}

export async function gatherEvidence(opts: GatherEvidenceOpts): Promise<EvidencePack> {
  const query = userQuery(opts.query) || opts.query.trim();
  let chunks = filterRagEchoes(query, rerankRagHits(query, opts.ragHits ?? []));
  let hasAnswer = scoreEvidencePack(query, chunks);
  const hasLiveEvidence = chunks.some((c) => c.source === 'web' || c.source === 'tool');

  // Factual turns need live web/tool evidence — RAG chat rows alone must not skip search.
  if (!opts.requireWeb || (hasAnswer && hasLiveEvidence)) {
    return { chunks, hasAnswer, query };
  }

  if (!opts.toolsEnabled) {
    return { chunks, hasAnswer: false, query, missReason: 'tools_off' };
  }
  if (!opts.webTool || !opts.runWebSearch) {
    return { chunks, hasAnswer: false, query, missReason: 'no_web_tool' };
  }

  const online = await isOnline();
  if (!online) {
    return { chunks, hasAnswer: false, query, needsNetwork: true };
  }

  const webText = await opts.runWebSearch(query);

  if (!webText) {
    return { chunks, hasAnswer: false, query, missReason: 'empty' };
  }
  if (isOfflineToolOutput(webText)) {
    return { chunks, hasAnswer: false, query, needsNetwork: true };
  }
  if (isWebSetupOutput(webText)) {
    return { chunks, hasAnswer: false, query, missReason: 'setup', setupHint: webText };
  }

  const webChunk: EvidenceChunk = { text: trimWords(webText), source: 'web', score: 0.85 };
  chunks = [webChunk, ...chunks].slice(0, 3);
  return { chunks, hasAnswer: true, query };
}

export function evidenceTexts(pack: EvidencePack): string[] {
  return pack.chunks.map((c) => c.text);
}
