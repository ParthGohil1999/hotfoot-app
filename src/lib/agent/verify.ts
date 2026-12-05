import {
  isDegenerateText,
  isScriptSoup,
  isToolJunk,
  isTrainingLeak,
  looksLikeCapabilityRefusal,
} from '@/lib/inference/guardrails';
import { lexicalOverlap } from '@/lib/agent/evidence';

export type VerifyResult = {
  ok: boolean;
  reason?: string;
};

const LATIN = /[A-Za-z]/;
const CJK = /[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff]/;
const ARABIC = /[\u0600-\u06ff]/;

function dominantScript(text: string): 'latin' | 'cjk' | 'arabic' | 'other' {
  if (CJK.test(text)) return 'cjk';
  if (ARABIC.test(text)) return 'arabic';
  if (LATIN.test(text)) return 'latin';
  return 'other';
}

export function verifyLanguageMatch(userText: string, reply: string): VerifyResult {
  const userScript = dominantScript(userText);
  const replyScript = dominantScript(reply);
  if (userScript === 'latin' && (replyScript === 'cjk' || replyScript === 'arabic')) {
    return { ok: false, reason: 'language_drift' };
  }
  if (userScript === 'latin' && /\b(adalah|versi|terbaru|yang|dari|phiên bản|là một|phần mềm)\b/i.test(reply)) {
    return { ok: false, reason: 'language_drift' };
  }
  if (userScript === 'other' || replyScript === 'other') return { ok: true };
  if (userScript !== replyScript) return { ok: false, reason: 'language_drift' };
  return { ok: true };
}

export function verifyEmojiDensity(reply: string): VerifyResult {
  const t = reply ?? '';
  if (t.length < 12) return { ok: true };
  const symbols = (t.match(/[\u{1F300}-\u{1FAFF}\u2600-\u27BF]/gu) ?? []).length;
  const ratio = symbols / t.length;
  if (ratio > 0.08) return { ok: false, reason: 'emoji_density' };
  const nonWord = (t.match(/[^\w\s.,!?'"()-]/g) ?? []).length;
  if (nonWord / t.length > 0.15) return { ok: false, reason: 'symbol_density' };
  return { ok: true };
}

export function verifyEvidenceOverlap(
  query: string,
  reply: string,
  evidenceTexts: string[],
): VerifyResult {
  if (!evidenceTexts.length) return { ok: false, reason: 'no_evidence' };
  for (const ev of evidenceTexts) {
    if (lexicalOverlap(reply, ev) >= 0.2 || lexicalOverlap(query, reply) >= 0.15) {
      return { ok: true };
    }
    const replyTokens = new Set(
      reply
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 3),
    );
    const evTokens = new Set(
      ev
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 3),
    );
    let hit = 0;
    for (const w of replyTokens) {
      if (evTokens.has(w)) hit++;
    }
    if (replyTokens.size && hit / replyTokens.size >= 0.25) return { ok: true };
  }
  return { ok: false, reason: 'evidence_overlap' };
}

export function verifyJunk(reply: string): VerifyResult {
  if (isToolJunk(reply) || isDegenerateText(reply) || isScriptSoup(reply) || isTrainingLeak(reply)) {
    return { ok: false, reason: 'junk' };
  }
  return { ok: true };
}

export function verifyReply(opts: {
  userText: string;
  reply: string;
  factualTurn?: boolean;
  evidenceTexts?: string[];
}): VerifyResult {
  const junk = verifyJunk(opts.reply);
  if (!junk.ok) return junk;
  const lang = verifyLanguageMatch(opts.userText, opts.reply);
  if (!lang.ok) return lang;
  const emoji = verifyEmojiDensity(opts.reply);
  if (!emoji.ok) return emoji;
  if (opts.factualTurn && opts.evidenceTexts?.length) {
    // "I cannot provide real-time…" while evidence sits in front of the model.
    if (looksLikeCapabilityRefusal(opts.reply)) return { ok: false, reason: 'capability_refusal' };
    return verifyEvidenceOverlap(opts.userText, opts.reply, opts.evidenceTexts);
  }
  return { ok: true };
}
