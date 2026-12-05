import {
  isDegenerateText,
  isRamblingReply,
  isScriptSoup,
  isTrainingLeak,
  isToolJunk,
  looksLikeCapabilityRefusal,
  phraseGroundedInFact,
  sanitizeChatReply,
} from '@/lib/inference/guardrails';
import {
  detectSocialKind,
  formatMemoryQuote,
  pickSocialTemplate,
  safeRefusal,
  type RefusalReason,
  type SocialKind,
} from '@/lib/inference/templates';

export type RagChunk = { content: string; score: number };

export type GroundingContext = {
  userText: string;
  priorUser: string[];
  assistantHistory: string[];
  facts: string;
  toolFact?: string;
  ragChunks?: RagChunk[];
  slug: string;
  tiny: boolean;
  intent?: string;
  memoryTurn?: boolean;
  factualTurn?: boolean;
  evidenceTexts?: string[];
  /** Essay / long-form — disable one-sentence clamps and rambling checks. */
  wantsLongForm?: boolean;
  skipVerify?: boolean;
};

export type GroundingResult = {
  text: string;
  ok: boolean;
  reason?: string;
  fallbackKind?: SocialKind | RefusalReason | 'tool_fact' | 'memory_quote';
  path?: 'template' | 'verified' | 'fallback';
};

export type ClaimKind =
  | 'temporal'
  | 'possessive_user'
  | 'familiarity'
  | 'number'
  | 'proper_noun';

export type Claim = { kind: ClaimKind; text: string };

const TEMPORAL =
  /\b(tomorrow|yesterday|tonight|this morning|this afternoon|next week|last week|your plans|your schedule|your calendar)\b/gi;

const POSSESSIVE_USER =
  /\b(your plans|your schedule|your calendar|your appointment|your meeting|your trip|your birthday)\b/gi;

const FAMILIARITY =
  /\b(dear friend|Hi Again|celebrate life|Let me hear yours|good to see you again|long time no see)\b/gi;

const STOP = new Set(
  'the and for with from that this what when where how why can you your have are was were will would could should about into just like than then them they their there here'.split(
    ' ',
  ),
);

function norm(s: string): string {
  return (s ?? '').toLowerCase().replace(/\s+/g, ' ').trim();
}

function allowlistText(ctx: GroundingContext): string {
  const parts = [
    ctx.userText,
    ...ctx.priorUser,
    ...ctx.assistantHistory,
    ctx.facts,
    ctx.toolFact ?? '',
    ...(ctx.ragChunks ?? []).map((c) => c.content),
    ...(ctx.evidenceTexts ?? []),
  ];
  return parts.filter(Boolean).join('\n');
}

function tokenSet(s: string): Set<string> {
  return new Set(
    norm(s)
      .split(/[^a-z0-9]+/)
      .filter((w) => w.length > 2 && !STOP.has(w)),
  );
}

/** Claims that must be grounded in context when present in a reply. */
export function extractClaims(text: string): Claim[] {
  const t = (text ?? '').trim();
  if (!t) return [];
  const claims: Claim[] = [];
  for (const m of t.matchAll(TEMPORAL)) {
    if (m[0]) claims.push({ kind: 'temporal', text: m[0] });
  }
  for (const m of t.matchAll(POSSESSIVE_USER)) {
    if (m[0]) claims.push({ kind: 'possessive_user', text: m[0] });
  }
  for (const m of t.matchAll(FAMILIARITY)) {
    if (m[0]) claims.push({ kind: 'familiarity', text: m[0] });
  }
  for (const m of t.matchAll(/\b\d[\d.,]{1,}\b/g)) {
    if (m[0]) claims.push({ kind: 'number', text: m[0] });
  }
  for (const m of t.matchAll(/\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]+){0,2}\b/g)) {
    const w = m[0];
    if (w && !/^(Hi|Hey|Hello|The|What|When|Where|How|Why|Yes|No|Okay|Sure)$/i.test(w)) {
      claims.push({ kind: 'proper_noun', text: w });
    }
  }
  return claims;
}

function claimInHaystack(claim: Claim, hay: string, hayNorm: string): boolean {
  const c = norm(claim.text);
  if (!c) return true;
  if (hayNorm.includes(c)) return true;
  if (claim.kind === 'familiarity' || claim.kind === 'temporal' || claim.kind === 'possessive_user') {
    return false;
  }
  if (claim.kind === 'number') {
    const digits = c.replace(/\D/g, '');
    return digits.length >= 2 && hay.replace(/\D/g, '').includes(digits);
  }
  if (claim.kind === 'proper_noun') {
    return hayNorm.includes(c);
  }
  return true;
}

function replyLanguageMatchesUser(userText: string, reply: string): boolean {
  const cjk = /[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff]/;
  const arabic = /[\u0600-\u06ff]/;
  const userLatin = /[A-Za-z]/.test(userText);
  if (userLatin && (cjk.test(reply) || arabic.test(reply))) return false;
  if (userLatin && /\b(adalah|versi|terbaru|yang|dari|untuk|dengan|phiên bản|là một|phần mềm)\b/i.test(reply)) {
    return false;
  }
  return true;
}

function overlapWithEvidence(reply: string, evidence: string[]): boolean {
  const replyTokens = tokenSet(reply);
  if (!replyTokens.size) return false;
  for (const ev of evidence) {
    const chunkTokens = tokenSet(ev);
    let hit = 0;
    for (const w of replyTokens) {
      if (chunkTokens.has(w)) hit++;
    }
    if (hit / replyTokens.size >= 0.2) return true;
  }
  return false;
}

function overlapWithChunks(reply: string, chunks: RagChunk[]): boolean {
  const replyTokens = tokenSet(reply);
  if (!replyTokens.size) return false;
  for (const chunk of chunks) {
    const chunkTokens = tokenSet(chunk.content);
    let hit = 0;
    for (const w of replyTokens) {
      if (chunkTokens.has(w)) hit++;
    }
    const ratio = hit / replyTokens.size;
    if (ratio >= 0.35) return true;
  }
  return false;
}

export function verifyReplyGrounded(reply: string, ctx: GroundingContext): GroundingResult {
  const text = (reply ?? '').trim();
  if (!text) {
    return { text: '', ok: false, reason: 'empty', fallbackKind: 'no_context', path: 'fallback' };
  }
  if (ctx.skipVerify) {
    return { text, ok: true, path: 'verified' };
  }

  if (ctx.toolFact?.trim()) {
    if (ctx.tiny && isRamblingReply(text)) {
      return { text: ctx.toolFact.trim(), ok: true, path: 'verified' };
    }
    if (looksLikeCapabilityRefusal(text)) {
      return { text, ok: false, reason: 'capability_refusal', fallbackKind: 'tool_fact', path: 'fallback' };
    }
    if (!phraseGroundedInFact(text, ctx.toolFact)) {
      return { text, ok: false, reason: 'numbers_mismatch', fallbackKind: 'tool_fact', path: 'fallback' };
    }
    const hay = allowlistText(ctx);
    const claims = extractClaims(text).filter((c) => c.kind !== 'number');
    const hayNorm = norm(hay);
    for (const claim of claims) {
      if (!claimInHaystack(claim, hay, hayNorm)) {
        return { text, ok: false, reason: `ungrounded_${claim.kind}`, fallbackKind: 'tool_fact', path: 'fallback' };
      }
    }
    return { text, ok: true, path: 'verified' };
  }

  if (isToolJunk(text) || isDegenerateText(text) || isScriptSoup(text) || isTrainingLeak(text)) {
    return { text, ok: false, reason: 'junk', fallbackKind: 'ungrounded', path: 'fallback' };
  }

  if (ctx.tiny && isRamblingReply(text) && !ctx.wantsLongForm) {
    return { text, ok: false, reason: 'rambling', fallbackKind: 'ungrounded', path: 'fallback' };
  }

  if (ctx.memoryTurn && ctx.ragChunks?.length) {
    const top = ctx.ragChunks[0]!;
    if (!overlapWithChunks(text, ctx.ragChunks)) {
      return {
        text,
        ok: false,
        reason: 'memory_overlap',
        fallbackKind: 'memory_quote',
        path: 'fallback',
      };
    }
    if (top.score < 0.35) {
      return { text, ok: false, reason: 'weak_rag', fallbackKind: 'no_memory', path: 'fallback' };
    }
    return { text, ok: true, path: 'verified' };
  }

  if (ctx.factualTurn && ctx.evidenceTexts?.length) {
    if (!replyLanguageMatchesUser(ctx.userText, text)) {
      return {
        text,
        ok: false,
        reason: 'language_drift',
        fallbackKind: 'no_context',
        path: 'fallback',
      };
    }
    if (!overlapWithEvidence(text, ctx.evidenceTexts)) {
      return {
        text,
        ok: false,
        reason: 'factual_overlap',
        fallbackKind: 'no_context',
        path: 'fallback',
      };
    }
    return { text, ok: true, path: 'verified' };
  }

  // Open generative chat (essays, explanations, follow-ups): do not require every
  // proper noun / number to appear in the user message — that false-refuses good answers.
  // Keep strict claim checks for memory / tool-fact turns only (handled above).
  if (!ctx.memoryTurn && !ctx.toolFact?.trim()) {
    if (ctx.tiny) {
      const claims = extractClaims(text);
      for (const claim of claims) {
        if (claim.kind === 'temporal' || claim.kind === 'possessive_user' || claim.kind === 'familiarity') {
          return {
            text,
            ok: false,
            reason: `tiny_${claim.kind}`,
            fallbackKind: 'ungrounded',
            path: 'fallback',
          };
        }
      }
    }
    return { text, ok: true, path: 'verified' };
  }

  const hay = allowlistText(ctx);
  const hayNorm = norm(hay);
  const claims = extractClaims(text);

  for (const claim of claims) {
    if (!claimInHaystack(claim, hay, hayNorm)) {
      return {
        text,
        ok: false,
        reason: `ungrounded_${claim.kind}`,
        fallbackKind: ctx.memoryTurn ? 'no_memory' : 'no_context',
        path: 'fallback',
      };
    }
  }

  return { text, ok: true, path: 'verified' };
}

function resolveFallback(ctx: GroundingContext, result: GroundingResult): string {
  const kind = result.fallbackKind;
  if (kind === 'tool_fact' && ctx.toolFact?.trim()) return ctx.toolFact.trim();
  if (kind === 'memory_quote' && ctx.ragChunks?.[0]?.content) {
    return formatMemoryQuote(ctx.ragChunks[0].content);
  }
  if (kind === 'no_memory') return safeRefusal('no_memory');
  if (kind === 'no_context' || kind === 'ungrounded') {
    const social = detectSocialKind(ctx.userText);
    if (social) return pickSocialTemplate(social, ctx.userText);
    return safeRefusal(kind === 'ungrounded' ? 'ungrounded' : 'no_context');
  }
  const social = detectSocialKind(ctx.userText);
  if (social) return pickSocialTemplate(social, ctx.userText);
  return safeRefusal('ungrounded');
}

export function applyGrounding(
  reply: string,
  ctx: GroundingContext,
  opts?: { maxLen?: number; oneSentence?: boolean },
): GroundingResult {
  const cleaned = sanitizeChatReply(reply, {
    maxLen: opts?.maxLen ?? (ctx.tiny && !ctx.wantsLongForm ? 120 : undefined),
    oneSentence: opts?.oneSentence ?? (ctx.tiny && !ctx.wantsLongForm),
  });
  const verified = verifyReplyGrounded(cleaned, ctx);
  if (verified.ok) {
    return { ...verified, text: cleaned };
  }
  const fallback = resolveFallback(ctx, verified);
  return {
    text: fallback,
    ok: false,
    reason: verified.reason,
    fallbackKind: verified.fallbackKind,
    path: 'fallback',
  };
}

export function buildGroundingContext(params: {
  userText: string;
  priorUser?: string[];
  assistantHistory?: string[];
  facts?: string;
  toolFact?: string;
  ragChunks?: RagChunk[];
  slug: string;
  tiny: boolean;
  intent?: string;
  memoryTurn?: boolean;
  factualTurn?: boolean;
  evidenceTexts?: string[];
  wantsLongForm?: boolean;
  skipVerify?: boolean;
}): GroundingContext {
  return {
    userText: params.userText,
    priorUser: params.priorUser ?? [],
    assistantHistory: params.assistantHistory ?? [],
    facts: params.facts ?? '',
    toolFact: params.toolFact,
    ragChunks: params.ragChunks,
    slug: params.slug,
    tiny: params.tiny,
    intent: params.intent,
    memoryTurn: params.memoryTurn,
    factualTurn: params.factualTurn,
    evidenceTexts: params.evidenceTexts,
    wantsLongForm: params.wantsLongForm,
    skipVerify: params.skipVerify,
  };
}

export const RAG_MEMORY_THRESHOLD = 0.35;

export function topRagChunks(chunks: RagChunk[] | undefined, minScore = RAG_MEMORY_THRESHOLD): RagChunk[] {
  if (!chunks?.length) return [];
  return chunks.filter((c) => c.score >= minScore).slice(0, 3);
}
