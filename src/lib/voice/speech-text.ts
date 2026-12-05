import { sanitizeChatReply } from '@/lib/inference/guardrails';

const MAX_SPOKEN_CHARS = 800;

export function textForSpeech(raw: string): string {
  const cleaned = sanitizeChatReply(raw, { maxLen: 8000 }).replace(/\s+/g, ' ').trim();
  if (cleaned.length <= MAX_SPOKEN_CHARS) return cleaned;
  const cut = cleaned.slice(0, MAX_SPOKEN_CHARS);
  const lastStop = Math.max(cut.lastIndexOf('.'), cut.lastIndexOf('!'), cut.lastIndexOf('?'));
  const body = lastStop > 200 ? cut.slice(0, lastStop + 1) : cut;
  return `${body} … See chat for the full answer.`;
}
