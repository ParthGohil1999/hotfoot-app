import { hasToolCallMarkup, stripToolCallMarkup } from '@/lib/inference/tool-calls';

const TRAINING_LEAK =
  /\b(?:Human|Assistant|User|System)\s*:/i;

const FOREIGN_SCRIPT =
  /[\u4e00-\u9fff\u3400-\u4dbf\u3040-\u30ff\u0590-\u05ff\u0600-\u06ff\u0400-\u04ff]/;

/** Latin chat followed by CJK/Hebrew/Arabic/hashtag template soup. */
export function isScriptSoup(text: string): boolean {
  const t = text ?? '';
  if (t.length < 20 || !/[A-Za-z]{5,}/.test(t)) return false;
  if (FOREIGN_SCRIPT.test(t)) return true;
  if (/#[\p{L}\p{N}_-]{2,}/u.test(t)) return true;
  if (/（[^）]{0,48}）/.test(t)) return true;
  if (/\(Local Time\)/i.test(t)) return true;
  return false;
}

/** Cut before non-Latin script / hashtag / template junk. */
export function trimScriptSoup(text: string): string {
  if (!text) return text;
  const markers = [
    FOREIGN_SCRIPT,
    /#[\p{L}\p{N}_-]{2,}/u,
    /（/,
    /\(Local Time\)/i,
    /[\u{1F300}-\u{1FAFF}][\u0400-\u04FF]{2,}/u,
    TRAINING_LEAK,
  ];
  let cut = text.length;
  for (const re of markers) {
    const m = re.exec(text);
    if (m?.index != null && m.index > 16) cut = Math.min(cut, m.index);
  }
  if (cut >= text.length) return text;
  const out = text.slice(0, cut).trim();
  return out.length > 8 ? out : text.slice(0, 160).trim();
}

/** Fine-tune / SFT transcript leaked into the bubble. */
export function isTrainingLeak(text: string): boolean {
  const t = text ?? '';
  if (!t.trim()) return false;
  if (TRAINING_LEAK.test(t)) return true;
  if (/\bCorrect choice is\b/i.test(t)) return true;
  if (/\bWhich is correct\?\s*[AB]\)/i.test(t)) return true;
  // Emoji glued to Cyrillic or other script soup (e.g. 😊ировHuman)
  if (/[\u{1F300}-\u{1FAFF}][\u0400-\u04FF]{2,}/u.test(t)) return true;
  if (/\bHuman\s*:/i.test(t) && /\bAssistant\s*:/i.test(t)) return true;
  return false;
}

/** Cut before leaked role-play / quiz transcript. */
export function trimTrainingLeak(text: string): string {
  if (!text) return text;
  const markers = [
    /[\u{1F300}-\u{1FAFF}][\u0400-\u04FF]{2,}/u,
    /\bHuman\s*:/i,
    /\bAssistant\s*:/i,
    /\bUser\s*:/i,
    /\bSystem\s*:/i,
    /\bCorrect choice is\b/i,
    /\bWhich is correct\?\s*[AB]\)/i,
  ];
  let cut = text.length;
  for (const re of markers) {
    const m = re.exec(text);
    if (m?.index != null && m.index > 12) cut = Math.min(cut, m.index);
  }
  if (cut >= text.length) return text;
  const out = text.slice(0, cut).trim();
  return out.length > 8 ? out : text.slice(0, 280).trim();
}

export function capChatReply(text: string, max = 480): string {
  const t = (text ?? '').trim();
  if (t.length <= max) return t;
  const slice = t.slice(0, max);
  const last = Math.max(slice.lastIndexOf('. '), slice.lastIndexOf('! '), slice.lastIndexOf('? '));
  return (last > 32 ? slice.slice(0, last + 1) : slice).trim();
}

export function isShortGreeting(text: string): boolean {
  const t = (text ?? '').trim();
  return t.length <= 28 && /^(hi+|hey+|hello+|yo+|hiya+)\b[!?.]*$/i.test(t);
}

/** Over-friendly multi-sentence slop common on tiny models. */
export function isRamblingReply(text: string): boolean {
  const t = (text ?? '').trim();
  if (t.length < 40) return false;
  const parts = t.split(/[.!?]+/).filter((s) => s.trim().length > 3);
  if (parts.length >= 3) return true;
  if (/\bdear friend\b/i.test(t)) return true;
  if (/\bHi Again\b/i.test(t)) return true;
  if (/\bcelebrate life\b/i.test(t)) return true;
  if (/\bLet me hear yours\b/i.test(t)) return true;
  return false;
}

/** Final pass before a reply hits the bubble. Never returns empty if raw had usable text. */
export function sanitizeChatReply(
  text: string,
  opts?: { maxLen?: number; oneSentence?: boolean },
): string {
  const raw = (text ?? '').trim();
  if (!raw) return '';
  const leaked = isScriptSoup(raw) || isTrainingLeak(raw);
  let t = trimScriptSoup(trimTrainingLeak(stripThink(raw)));
  t = trimDegenerate(t);
  const junk =
    leaked ||
    isScriptSoup(t) ||
    isTrainingLeak(t) ||
    isDegenerateText(t) ||
    raw.length - t.length > 20;
  // Only collapse to one sentence when asked (tiny models) or the text is junk.
  // Multi-sentence essays must NOT be treated as "rambling" here.
  if (opts?.oneSentence || junk) {
    t = firstChatSentence(raw);
  }
  if (!t.trim()) t = firstChatSentence(raw);
  if (opts?.maxLen) t = capChatReply(t, opts.maxLen);
  const out = t.trim();
  return out || firstChatSentence(raw);
}

export const LONG_FORM_MAX_WORDS = 50;

export function countWords(text: string): number {
  return (text ?? '').trim().split(/\s+/).filter(Boolean).length;
}

/** Keep the first N words, preferring a sentence boundary. */
export function capWords(text: string, maxWords: number): string {
  const t = (text ?? '').trim();
  if (!t || maxWords < 1) return t;
  const words = t.split(/\s+/);
  if (words.length <= maxWords) return t;
  const cut = words.slice(0, maxWords).join(' ');
  const lastStop = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  if (lastStop > 40) return cut.slice(0, lastStop + 1).trim();
  return `${cut.replace(/[,:;–—-]\s*$/, '')}.`;
}

/** Runaway space-separated noun lists with no real sentences (common on 1–2B models). */
export function isWordSalad(text: string): boolean {
  const t = (text ?? '').trim();
  if (t.length < 40) return false;
  const tail = t.slice(-700);
  if (
    /\b(?:reliability|scalability|versatility|flexibility|robustness|transparency|accountability)\b[\s\S]{0,160}\b(?:compatibility|interoperability|innovation|progression)\b/i.test(
      tail,
    )
  ) {
    return true;
  }
  if (
    /\b(?:noun|pronoun|verb|adjective|adverb|conjunction|interjection|preposition)\b[\s\S]{0,220}\b(?:quantifier|determiner|clause|phrase|sentence)\b/i.test(
      tail,
    )
  ) {
    return true;
  }
  const run = tail.match(/\b([a-z]{3,14}(?:,\s*|\s+)){18,}[a-z]{3,14}\b/i);
  if (run?.index != null) {
    const before = tail.slice(0, run.index);
    if (!/[.!?]/.test(before.slice(-100))) return true;
  }
  const words = tail.split(/\s+/).filter((w) => /^[a-z]{3,14}$/i.test(w));
  // True salad has no sentence punctuation. Normal essays have periods.
  if (words.length >= 24 && (tail.match(/[.!?]/g) ?? []).length === 0) return true;
  return false;
}

/** "Sure", "Okay," — not a completed essay. */
export function isAckOnlyReply(text: string): boolean {
  const t = (text ?? '').trim();
  if (!t) return true;
  if (t.length > 48) return false;
  return /^(?:sure|okay|ok|yes|yep|of course|certainly|absolutely|got it|will do)[!.,"'\s]*$/i.test(t);
}

export function isWeakLongFormReply(text: string, minChars = 120): boolean {
  const t = (text ?? '').trim();
  if (!t || t.length < minChars) return true;
  if (isAckOnlyReply(t)) return true;
  if (isWordSalad(t)) return true;
  if (isToolJunk(t)) return true;
  return false;
}

/** Keep prose before a noun-list / grammar-list collapse. */
export function trimWordSalad(text: string): string {
  const t = (text ?? '').trim();
  if (!t || !isWordSalad(t)) return t;
  const markers = [
    /\b(?:reliability|scalability|versatility|flexibility|robustness)\b/i,
    /\b(?:noun|pronoun|verb|adjective|conjunction|interjection)\b/i,
    /\benabling\s+[a-z]{3,12}(?:\s+[a-z]{3,12}){6,}/i,
    /\b([a-z]{3,14}\s+){10,}[a-z]{3,14}\b/i,
  ];
  let cut = t.length;
  for (const re of markers) {
    const m = re.exec(t);
    if (m?.index != null && m.index > 32) cut = Math.min(cut, m.index);
  }
  const out = t.slice(0, cut).replace(/\s*(?:\.{3}|…)\s*Please let me know[\s\S]*$/i, '').trim();
  if (out.length >= 60 && /[.!?]/.test(out)) {
    const lastStop = Math.max(out.lastIndexOf('. '), out.lastIndexOf('! '), out.lastIndexOf('? '));
    if (lastStop > 40) return out.slice(0, lastStop + 1).trim();
    return out;
  }
  const sentences = out.match(/^[\s\S]+?[.!?](?:\s|$)/g);
  if (sentences?.length) return sentences.join('').trim();
  return out.length >= 40 ? out : t.slice(0, 160).trim();
}

export function polishLongFormReply(text: string): string {
  let t = trimWordSalad((text ?? '').trim());
  t = t.replace(/\s*(?:\.{3}|…)\s*Please let me know[\s\S]*$/i, '').trim();
  return capWords(t, LONG_FORM_MAX_WORDS);
}

/** Detect runaway repetition / template collapse in streamed text. */
export function isDegenerateText(text: string): boolean {
  if (!text) return false;
  if (text.length > 32 && isScriptSoup(text)) return true;
  if (text.length > 48 && isTrainingLeak(text)) return true;
  // Bracket / JSON soup: [[{ - [ : - ] … — catch before the length floor.
  if (text.length > 40 && /\[\[\{/.test(text)) return true;
  if (text.length > 24 && /\\end\{(?:json|array|code)\}/.test(text)) return true;
  if (text.length > 24 && /SELECT\s+\*\s+FROM/i.test(text) && /<int_value>/.test(text)) return true;
  if (text.length > 48) {
    const punct = (text.match(/[\[\]{}:.\-]/g) ?? []).length;
    if (punct / text.length > 0.35) return true;
  }
  if (text.length < 96) return false;
  if (isWordSalad(text)) return true;
  const tail = text.slice(-500);
  // Same chunk glued many times: PatternPatternPattern…
  if (/(.{6,48})\1{5,}/i.test(tail)) return true;
  // Same word repeated: Expertise Expertise Expertise…
  if (/(\b[\w'-]{3,}\b)(?:[\s,.;:!?]+\1){12,}/i.test(tail)) return true;
  // Long run with almost no spaces (token salad)
  if (/\S{72,}/.test(tail)) return true;
  // Placeholder / form vomit common on tiny models
  if (/(?:\[(?:date|name|address|university|activity)[^\]]*\][\s,]*){4,}/i.test(tail)) return true;
  if (/(?:Date\s*\/\s*Time\s*[|\[]?){4,}/i.test(tail)) return true;
  return false;
}

/** Hammer emits `[]` or fenced `[]` when it skips tools instead of answering. */
export function isEmptyToolPayload(text: string): boolean {
  const t = (text ?? '')
    .replace(/```[\s\S]*?```/g, (block) => block.replace(/```\w*/g, '').replace(/```/g, ''))
    .replace(/`/g, '')
    .trim();
  return t === '' || t === '[]' || t === '{}' || t === 'null' || /^[\[{]\s*[\]}]$/.test(t);
}

/** Leading `[]` / fenced `[]` even when the model then dumps latex, SQL, or JSON. */
export function isFailedToolPreamble(text: string): boolean {
  const raw = (text ?? '').trim();
  if (isEmptyToolPayload(raw)) return true;
  if (/^(?:```[\w]*\s*)?\[\s*\]/.test(raw)) return true;
  if (/\\end\{(?:json|array|code)\}/.test(raw)) return true;
  return false;
}

/** Hammer tool-template soup that must never reach the bubble (stream or final). */
export function isToolJunk(text: string): boolean {
  const t = text ?? '';
  if (!t.trim()) return false;
  if (isFailedToolPreamble(t) || isEmptyToolPayload(t) || isDegenerateText(t)) return true;
  if (t.length > 80 && isTrainingLeak(t)) return true;
  if (/\[None\]/i.test(t)) return true;
  if (/Please provide your response here/i.test(t)) return true;
  if (/BEGIN_OF_TASK|End_of_task|\[END_OF_TASK\]/i.test(t)) return true;
  if (/Please provide your response without any formatting/i.test(t)) return true;
  if (/\\boxed\s*\{/.test(t)) return true;
  if (/```json\s*\[\s*\]/i.test(t)) return true;
  if (/^\s*```json\s*$/im.test(t) && /\[\s*\]/.test(t)) return true;
  const trimmed = t.trim();
  if (hasToolCallMarkup(t)) return true;
  if (/^\[\{/.test(trimmed) && /"name"\s*:/.test(trimmed)) return true;
  if (looksLikeJsonPayload(trimmed) && /"(?:symbol|quotes|hits|v)"\s*:/.test(trimmed)) return true;
  return false;
}

export function stripBareToolJson(text: string): string {
  const t = (text ?? '').trim();
  if (isEmptyToolPayload(t)) return '';
  return t;
}

/**
 * Model claims it lacks the ability/data to answer ("I cannot provide real-time…",
 * "I don't have access to…") — almost always a hallucinated refusal right after a
 * tool already fetched the answer. Only treat short replies as refusals; a long
 * answer that mentions a limitation in passing is a real answer.
 */
const CAPABILITY_REFUSAL =
  /(?:\bi\s+(?:cannot|can't|can not|couldn't|could not|am unable to|do not|don't)\s+(?:provide|give|answer|fetch|retrieve|access|tell|show|check|find|get)\b|\bunable to (?:provide|give|answer|fetch|retrieve|access)\b|\bnot able to (?:provide|give|answer|access)\b|\b(?:don't|do not) have (?:access to )?(?:real[- ]?time|live|current|up[- ]?to[- ]?date)\b)/i;

export function looksLikeCapabilityRefusal(text: string): boolean {
  const t = (text ?? '').trim();
  if (!t || t.length > 320) return false;
  return CAPABILITY_REFUSAL.test(t);
}

/** Pull `` / `` blocks out for the Thinking drawer. */
export function extractThink(text: string): { think: string; rest: string } {
  const parts: string[] = [];
  let rest = text ?? '';
  for (const tag of ['think', 'redacted_thinking'] as const) {
    const closed = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*?)<\\/${tag}>`, 'gi');
    const open = new RegExp(`<${tag}\\b[^>]*>([\\s\\S]*)$`, 'i');
    rest = rest.replace(closed, (_, inner: string) => {
      const t = String(inner).trim();
      if (t) parts.push(t);
      return '\n';
    });
    rest = rest.replace(open, (_, inner: string) => {
      const t = String(inner).trim();
      if (t) parts.push(t);
      return '';
    });
  }
  return { think: parts.join('\n\n').trim(), rest: rest.replace(/\n{3,}/g, '\n\n').trim() };
}

const TRIVIAL_VISIBLE = /^[\s()[\]{}.,;:!?'"`~\-–—]{0,16}$/;

/**
 * Visible assistant text. Qwen3 often puts essays in the think block while the
 * visible tail is empty or a single punctuation mark.
 */
export function visibleChatReply(
  text: string,
  opts?: { allowThinkFallback?: boolean; minVisible?: number },
): string {
  const { think, rest } = extractThink(text ?? '');
  const minVisible = opts?.minVisible ?? 40;
  let visible = rest.trim();
  if (!visible) {
    visible = (text ?? '')
      .replace(/<\/?think\b[^>]*>/gi, ' ')
      .replace(/<\/?redacted_thinking\b[^>]*>/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }
  if (
    opts?.allowThinkFallback &&
    think.length >= minVisible &&
    !isWordSalad(think) &&
    !isAckOnlyReply(think) &&
    (visible.length < minVisible || TRIVIAL_VISIBLE.test(visible))
  ) {
    return think.trim();
  }
  return visible;
}

/** Qwen3 often streams chain-of-thought in ``… which must never hit the bubble. */
export function stripThink(text: string): string {
  const { rest } = extractThink(text ?? '');
  if (rest.trim()) return rest;
  // Unclosed <think> swallowed everything — strip tags, keep body.
  return (text ?? '')
    .replace(/<\/?think\b[^>]*>/gi, ' ')
    .replace(/<\/?redacted_thinking\b[^>]*>/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Keep the first readable sentence before junk/leaks. */
export function firstChatSentence(text: string): string {
  const t = trimScriptSoup(trimTrainingLeak(stripThink(text ?? ''))).trim();
  if (!t) return '';
  const latin = (t.split(FOREIGN_SCRIPT)[0] ?? t).split(/#/)[0]?.trim() ?? t;
  const m = latin.match(/^[\s\S]{1,200}?[.!?](?:\s|$)/);
  let out = m?.[0]?.trim() ?? '';
  if (!out || out.length < 8) {
    out = (latin.split(/[.!?]/)[0]?.trim() ?? latin.slice(0, 120)).trim();
  }
  return out.replace(/\s*[\u{1F300}-\u{1FAFF}\u2600-\u27BF]+.*$/u, '').trim() || out.trim();
}

export function looksLikeJsonPayload(text: string): boolean {
  const t = (text ?? '').trim();
  if (!t) return false;
  if (/^\s*[{[]/.test(t) && /[}\]]\s*$/.test(t) && /"[A-Za-z0-9_]+"\s*:/.test(t)) return true;
  if (/\{\s*"(?:symbol|v|quotes|hits|ok)"\s*:/.test(t)) return true;
  return false;
}

/** Tool envelopes / quote objects must never become the chat bubble. */
export function hideModelPayload(text: string): string {
  let t = stripToolCallMarkup(stripThink(text));
  if (!t) return '';
  t = t.replace(/\s*\{\s*"v"\s*:\s*1\b[\s\S]*$/g, '').trim();
  t = t.replace(/\s*"hits"\s*:\s*\[[\s\S]*$/g, '').trim();
  const trimmed = t.trim();
  if (looksLikeJsonPayload(trimmed)) {
    try {
      const j = JSON.parse(trimmed) as { text?: unknown };
      if (typeof j.text === 'string' && j.text.trim() && !looksLikeJsonPayload(j.text)) {
        return j.text.trim();
      }
    } catch {
      /* fragment */
    }
    return '';
  }
  t = trimmed.replace(/\s*\{[^{}]*"(?:symbol|quotes|hits|v)"[\s\S]*$/g, '').trim();
  return t;
}

export function trimDegenerate(text: string): string {
  if (!text) return text;
  let t = trimScriptSoup(trimTrainingLeak(text));
  if (!isDegenerateText(t)) return t;
  const markers = [
    FOREIGN_SCRIPT,
    /#[\p{L}\p{N}_-]{2,}/u,
    /\[\[\{/,
    /(.{6,48})\1{3,}/i,
    /(\b[\w'-]{3,}\b)(?:[\s,.;:!?]+\1){8,}/i,
    /\S{72,}/,
    /(?:Date\s*\/\s*Time){2,}/i,
    TRAINING_LEAK,
  ];
  let cut = t.length;
  for (const re of markers) {
    const m = re.exec(t);
    if (m?.index != null && m.index > 24) cut = Math.min(cut, m.index);
  }
  const out = t.slice(0, cut).trim();
  return out.length > 16 ? out : t.slice(0, 160).trim();
}

/**
 * After a live lookup, the model may only rephrase the fact.
 * Any 2+ digit run in the reply must already appear in the fact (prices, scores, dates, counts).
 */
export function phraseGroundedInFact(said: string, fact: string): boolean {
  const reply = (said ?? '').trim();
  const src = (fact ?? '').trim();
  if (!reply || !src) return false;
  const runs = (s: string) =>
    (s.match(/\d[\d.,]*/g) ?? []).map((t) => t.replace(/\D/g, '')).filter((t) => t.length >= 2);
  const fromFact = runs(src);
  const fromReply = runs(reply);
  if (fromFact.length && !fromReply.length) return false;
  const hay = fromFact.join(' ');
  return fromReply.every((n) => hay.includes(n) || src.includes(n));
}

export const WINGMAN_SYSTEM = `You are Wingman, a helpful on-device assistant running on the user's phone.
Answer normally from your knowledge for general questions, writing, brainstorming, and explanations.
Prefer short answers unless they ask for length or detail (essay, steps, long explanation).
Do not invent personal memories, private schedules, or placeholder fields like [name] or [date].
Do not repeat words, glue words together, or dump training templates.
Only say you lack information for private/user-specific facts that are not in this chat or a tool result.
If tools are available, either call one tool as JSON like [{"name":"web_search","arguments":{"query":"..."}}] or answer in sentences. Never output an empty [].`;

export const WINGMAN_SYSTEM_TINY = `You are Wingman on the user's phone. Reply in 1–3 short sentences.
Answer everyday questions and writing requests normally from your knowledge.
Do not invent personal facts about the user. If a private detail is missing, say you don't know.`;

export const WINGMAN_SYSTEM_TINY_CREATIVE = `You are Wingman on the user's phone.
When the user asks you to write an essay, story, letter, or similar, write the full piece — not just "Sure" or "Okay".
Use clear sentences. Cap at 50 words even if they ask for more. Same language as the user.
Do not invent personal facts about the user.`;

export const WINGMAN_SYSTEM_CREATIVE = `You are Wingman on the user's phone.
When the user asks for an essay, story, letter, or similar writing:
- Write the piece immediately in clear sentences.
- Never reply with only "Sure", "Okay", or a one-line acknowledgment.
- Never dump long lists of single buzzwords or grammar terms — use prose.
- Stop at 50 words even if they ask for more. Same language as the user.`;

export const WINGMAN_SYSTEM_QWEN_TOOLS = `${WINGMAN_SYSTEM}
When you need a tool, emit exactly one call inside <tool_call>...</tool_call> as JSON: {"name":"tool_name","arguments":{...}}.
Do not mix tool JSON with normal sentences. Do not invent tool names.`;
