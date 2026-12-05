/** Closed-domain replies with zero factual risk. */

export type SocialKind =
  | 'greeting'
  | 'checkin'
  | 'thanks'
  | 'ack'
  | 'bye'
  | 'meta'
  | 'refusal_no_context'
  | 'refusal_no_memory';

export type RefusalReason = 'no_context' | 'no_memory' | 'ungrounded';

const SOCIAL: Record<SocialKind, string[]> = {
  greeting: [
    'Hi! How can I help you today?',
    'Hello — what can I do for you?',
    'Hey! What would you like to know?',
  ],
  checkin: [
    'All good here — what can I help with?',
    'Right here. What’s on your mind?',
    'Not much on my side. What do you need?',
  ],
  thanks: ['You’re welcome!', 'Anytime.', 'Glad to help.'],
  ack: ['Got it.', 'Okay.', 'Sure.'],
  bye: ['Bye! Talk soon.', 'See you later.', 'Take care!'],
  meta: [
    'I run on your phone. I can chat, remember our conversations, search the web, run tools, describe photos, and run scheduled automations — all on-device when possible.',
  ],
  refusal_no_context: [
    'I don’t have that information.',
    'I’m not sure — I don’t have context for that.',
  ],
  refusal_no_memory: [
    'I don’t have that in this chat.',
    'I couldn’t find that in our conversation history.',
  ],
};

const REFUSALS: Record<RefusalReason, string> = {
  no_context: SOCIAL.refusal_no_context[0]!,
  no_memory: SOCIAL.refusal_no_memory[0]!,
  ungrounded: 'I can only answer from what I know in this chat or from a tool result.',
};

function hashSeed(seed: string): number {
  let h = 0;
  for (let i = 0; i < seed.length; i++) h = (h * 31 + seed.charCodeAt(i)) | 0;
  return Math.abs(h);
}

export function pickSocialTemplate(kind: SocialKind, seed?: string): string {
  const rows = SOCIAL[kind];
  if (!rows.length) return '';
  if (!seed) return rows[0]!;
  return rows[hashSeed(seed) % rows.length]!;
}

export function safeRefusal(reason: RefusalReason): string {
  return REFUSALS[reason];
}

export function pickMetaTemplate(): string {
  return SOCIAL.meta[0]!;
}

export function detectMetaKind(text: string): boolean {
  const t = (text ?? '').trim().toLowerCase();
  if (!t || t.length > 120) return false;
  return (
    /\b(what can you do|what do you do|how can you help|your capabilities|what are you|who are you|help me understand what you|tell me what you can)\b/i.test(
      t,
    ) || /^(help|capabilities)\??$/i.test(t)
  );
}

/** Bare "what's going on / how's it going" — not a lookup for a song, news, or topic. */
export function isCasualCheckIn(text: string): boolean {
  const t = (text ?? '').trim();
  if (!t || t.length > 48) return false;
  const s = t
    .replace(/^[“”"'‘’]+|[“”"'‘’]+$/g, '')
    .replace(/[!?.…]+$/g, '')
    .trim();
  if (!s) return false;
  return (
    /^(?:(?:hey+|hi+|hello+|yo+)\s+)?(?:what'?s|whats|what is)\s+(?:up|going on|happening|new)(?:\s+(?:with you|with u|dude|man|bro))?$/i.test(
      s,
    ) ||
    /^(?:(?:hey+|hi+|hello+|yo+)\s+)?(?:how'?s|hows|how is)\s+(?:it going|everything|things)(?:\s+(?:with you|with u))?$/i.test(
      s,
    ) ||
    /^(?:(?:hey+|hi+|hello+|yo+)\s+)?(?:how are you|how're you|how r you|how r u|how you doing|you good|you alright)(?:\s+doing)?$/i.test(
      s,
    ) ||
    /^(?:sup|wassup|wazzup|whatcha up to|wyd)$/i.test(s)
  );
}

export function detectSocialKind(text: string): SocialKind | null {
  const t = (text ?? '').trim();
  if (detectMetaKind(t)) return 'meta';
  if (!t || t.length > 48) return null;
  if (isCasualCheckIn(t)) return 'checkin';
  if (/^(hi+|hey+|hello+|yo+|hiya+|howdy|greetings)\b[!?.]*$/i.test(t)) return 'greeting';
  if (/^(good\s+(morning|afternoon|evening|night))[!?.]*$/i.test(t)) return 'greeting';
  if (/^(thanks|thank you|thx|ty|much appreciated)[!?.]*$/i.test(t)) return 'thanks';
  if (/^(ok|okay|k|sure|cool|got it|sounds good|alright|yep|yeah|yes|no)[!?.]*$/i.test(t)) return 'ack';
  if (/^(bye|goodbye|see ya|cya|later|good night|gn)[!?.]*$/i.test(t)) return 'bye';
  return null;
}

export function formatMemoryQuote(content: string): string {
  const q = (content ?? '').trim();
  if (!q) return safeRefusal('no_memory');
  const clip = q.length > 280 ? `${q.slice(0, 277)}…` : q;
  return `From earlier: "${clip}"`;
}
