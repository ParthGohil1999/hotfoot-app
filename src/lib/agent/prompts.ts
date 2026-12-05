import {
  WINGMAN_SYSTEM,
  WINGMAN_SYSTEM_QWEN_TOOLS,
  WINGMAN_SYSTEM_TINY,
} from '@/lib/inference/guardrails';
import type { GenProfile } from '@/lib/agent/turn-policy';
import type { EvidenceChunk } from '@/lib/agent/evidence';

export const EVIDENCE_READER = `You are Wingman, a factual assistant on the user's phone.
Answer ONLY from the EVIDENCE block below.
Use the same language as the user's question.
Reply in 1–3 short sentences. No emoji. No guessing.
If EVIDENCE does not contain the answer, reply exactly: I don't have that information.`;

export const MEMORY_READER = `You are Wingman on the user's phone.
Answer ONLY from the chat excerpts provided.
Use the same language as the user.
One or two short sentences. No guessing.`;

export const TOOL_PHRASE = `You are Wingman on the user's phone.
Rephrase the LIVE FACT in 1–3 short sentences using only that fact.
Same language as the user. No JSON, no emoji, no extra claims.`;

export function systemForProfile(
  profile: GenProfile,
  opts?: { customCreative?: string | null; qwenTools?: boolean; micro?: boolean },
): string {
  switch (profile) {
    case 'factual':
      return EVIDENCE_READER;
    case 'memory':
      return MEMORY_READER;
    case 'tool_phrase':
      return TOOL_PHRASE;
    case 'creative':
      if (opts?.customCreative?.trim()) return opts.customCreative.trim();
      if (opts?.micro) return WINGMAN_SYSTEM_TINY;
      if (opts?.qwenTools) return WINGMAN_SYSTEM_QWEN_TOOLS;
      return WINGMAN_SYSTEM;
    default:
      return WINGMAN_SYSTEM;
  }
}

export function formatEvidenceUserMessage(question: string, chunks: EvidenceChunk[]): string {
  const lines = chunks.map((c) => `[${c.source}] ${c.text.trim()}`).join('\n');
  return `QUESTION: ${question.trim()}\n\nEVIDENCE:\n${lines || '(none)'}`;
}

export function formatMemoryUserMessage(question: string, chunkText: string): string {
  return `The user asked: ${question.trim()}\n\nEarlier in this chat:\n${chunkText}\n\nAnswer using only that text. One or two short sentences.`;
}

export function formatToolPhraseUserMessage(question: string, fact: string): string {
  return `The user asked: ${question.trim()}\n\nLive fact: ${fact.trim()}\n\nReply in 1–3 short sentences using only that fact. No JSON, no think tags.`;
}
