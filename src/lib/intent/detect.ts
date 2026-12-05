import { detectMetaKind, detectSocialKind } from '@/lib/inference/templates';

export type TurnIntent =
  | 'vision'
  | 'ocr'
  | 'transcribe'
  | 'docs'
  | 'web_search'
  | 'tools'
  | 'code'
  | 'heavy'
  | 'social'
  | 'meta'
  | 'memory'
  | 'factual'
  | 'flow'
  | 'chat';

export type TurnFile = { uri: string; name?: string; mime?: string };

export type TurnInput = {
  text: string;
  images?: string[];
  files?: TurnFile[];
  audio?: string[];
  toolHints?: { name: string; description: string }[];
  /** Cosine of the nearest indexed tool. Used instead of word-overlap to pick a tool model. */
  toolMatchScore?: number;
  flowHints?: { name: string; description: string }[];
  flowMatchScore?: number;
};

export type DetectedTurn = {
  intent: TurnIntent;
  reason: string;
};

function isDocFile(f: TurnFile): boolean {
  const name = `${f.name ?? ''} ${f.mime ?? ''} ${f.uri}`.toLowerCase();
  return /\.(pdf|txt|md|json|csv|html|rtf)(\?|$)/i.test(name) || /text\/|application\/pdf|markdown/.test(name);
}

function isAudioFile(f: TurnFile): boolean {
  const name = `${f.name ?? ''} ${f.mime ?? ''} ${f.uri}`.toLowerCase();
  return /\.(m4a|wav|mp3|aac|caf|ogg)(\?|$)/i.test(name) || /audio\//.test(name);
}

function askedToLookUp(q: string): boolean {
  return /\b(search (the )?web|look (it )?up|google|check online|find out)\b/i.test(q);
}

function isAsk(q: string): boolean {
  if (/\?\s*$/.test(q)) return true;
  // Include typo/common forms: Whats / what's / wat
  if (
    /^(who|what|whats|what's|wat|which|when|where|how|why|is|are|did|does|do|was|were|tell me|find|show|please|get|fetch|give|look)\b/i.test(
      q,
    )
  ) {
    return true;
  }
  if (/\b(show me|tell me|get me|look up)\b/i.test(q)) return true;
  return /\b(who|what|whats|what's|which|when|where|how (?:much|many)|on what date)\b/i.test(q);
}

function hasRecency(q: string): boolean {
  return /\b(right now|currently|tonight|today|yesterday|latest|most recent|\brecent\b|upcoming|scheduled|as of|live)\b/i.test(
    q,
  ) || /\b(?:this|the|next|coming|upcoming)\s+(?:week|weekend|month)\b/i.test(q);
}

/** Kind of answer that changes with the world — not a topic list (games, rockets, leagues). */
function hasWorldSlot(q: string): boolean {
  return /\b(price|rate|quote|worth|convert|exchange|\bfx\b|score|standings|table|fixture|headline|news|date|launch|release|schedule|winner|won|leads|leading|happening)\b/i.test(
    q,
  );
}

/** Builtin weather goes through the LLM, not the live-web shortcut. */
export function looksLikeWeatherAsk(text: string): boolean {
  return /\b(weather|forecast|raining|humidity|temperature|uv index)\b/i.test(text ?? '');
}

function hasSubject(q: string): boolean {
  if (/\$[A-Za-z]{1,5}\b/.test(q) || /\b(?:19|20)\d{2}\b/.test(q)) return true;
  if (/\b[A-Z]{2,5}\b/.test(q.replace(/^(Who|What|Which|When|Where|How)\b/, ''))) return true;
  if (
    /\b[A-Z][A-Za-z0-9:'’-]{2,}(?:\s+[A-Z][A-Za-z0-9:'’-]+){0,4}\b/.test(
      q.replace(/^(Who|What|Which|When|Where|How|The)\s+/, ''),
    )
  ) {
    return true;
  }
  const stop = new Set(
    'the and for please show tell get fetch give like nearby around here what whats how why can you just from this that with about onto into'.split(
      ' ',
    ),
  );
  const words = q
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length > 2 && !stop.has(w));
  return words.length >= 2;
}

/**
 * On-device weights cannot know the current world.
 * Search when this turn is an ask about that world (recency, a changing slot, a named subject).
 * Do not grow a domain list — the next topic will always miss it.
 */
export function looksLikeLiveFact(text: string): boolean {
  const q = (text ?? '').trim();
  if (q.length < 12) return false;
  if (detectSocialKind(q)) return false;
  if (askedToLookUp(q)) return true;
  if (/\b(i think|you think|should i|would you|your (name|opinion))\b/i.test(q) && !askedToLookUp(q)) {
    return false;
  }
  if (looksLikeWeatherAsk(q)) return false;
  const ask = isAsk(q);
  const recency = hasRecency(q);
  const slot = hasWorldSlot(q);
  const subject = hasSubject(q);
  if (ask && recency && (slot || subject)) return true;
  if (ask && slot && subject) return true;
  return false;
}

/** User asks about prior conversation content — needs RAG grounding. */
export function looksLikeMemoryAsk(text: string): boolean {
  const q = (text ?? '').trim();
  if (q.length < 8) return false;
  return (
    /\b(what did i say|what did you say|what did we talk|remember when|earlier you said|earlier i said|in our (last|previous) chat|from (our|the) conversation|you mentioned|i mentioned|did i (say|tell|mention)|recall when)\b/i.test(
      q,
    ) || /\b(do you remember|can you remember)\b/i.test(q)
  );
}

/** Factual encyclopedia-style ask — needs evidence, not parametric guessing. */
export function looksLikeFactualAsk(text: string): boolean {
  const q = (text ?? '').trim();
  if (q.length < 8) return false;
  if (detectSocialKind(q)) return false;
  if (looksLikeMemoryAsk(q)) return false;
  if (detectMetaKind(q)) return false;
  if (looksLikeLiveFact(q)) return false;
  if (
    /\b(write|compose|draft|generate|brainstorm|imagine|poem|story|essay|joke|roleplay)\b/i.test(q) &&
    !/\b(what is|who is|define)\b/i.test(q)
  ) {
    return false;
  }
  const factualPattern =
    /\b(what is|what's|whats|who is|who's|define|meaning of|tell me about|explain what|can you explain|what does|what do|how does)\b/i.test(
      q,
    );
  if (!factualPattern && !/\?\s*$/.test(q)) return false;
  if (factualPattern) return true;
  if (isAsk(q) && hasSubject(q)) return true;
  return false;
}

export function looksLikeMetaAsk(text: string): boolean {
  return detectMetaKind(text);
}

export function isCreativeIntent(text: string): boolean {
  const q = (text ?? '').trim();
  return (
    q.length > 700 ||
    /\b(step by step|in detail|analyze|compare|reason about|explain why|pros and cons)\b/i.test(q) ||
    /\b(write|compose|draft|generate|brainstorm|imagine)\b[\s\S]{0,48}\b(essay|article|story|letter|blog|report|poem|script|joke)\b/i.test(
      q,
    ) ||
    /\b\d{2,4}\s*words?\b/i.test(q) ||
    /\b(long|detailed)\s+(essay|answer|explanation|response|reply)\b/i.test(q)
  );
}

/** User asked for an essay, story, or other multi-paragraph output. */
export function wantsLongForm(text: string, intent?: TurnIntent): boolean {
  const q = (text ?? '').trim();
  return (
    intent === 'heavy' ||
    isCreativeIntent(q) ||
    /\b\d{2,4}\s*words?\b/i.test(q) ||
    /\b(write|compose|draft)\b[\s\S]{0,64}\b(essay|article|story|letter|blog|report|poem|script)\b/i.test(q)
  );
}

/**
 * On-device intent. Attachments win, then wording, then enabled-tool name overlap.
 * No second LLM.
 */
export function detectTurnIntent(input: TurnInput): DetectedTurn {
  const text = (input.text ?? '').trim();
  const images = input.images?.filter(Boolean) ?? [];
  const files = input.files ?? [];
  const audio = [
    ...(input.audio ?? []),
    ...files.filter(isAudioFile).map((f) => f.uri),
  ];
  const docs = files.filter((f) => isDocFile(f) && !isAudioFile(f));

  if (audio.length) {
    return { intent: 'transcribe', reason: 'Audio attached — speech to text, then chat' };
  }

  if (images.length) {
    if (/\b(ocr|extract text|read (the |this )?(text|screenshot)|transcribe (the |this )?(image|screenshot|photo))\b/i.test(text)) {
      return { intent: 'ocr', reason: 'Photo plus extract-text — OCR or vision' };
    }
    return { intent: 'vision', reason: 'Photo attached — vision model' };
  }

  if (docs.length) {
    return { intent: 'docs', reason: 'Document attached — read file, then chat' };
  }

  if (detectSocialKind(text)) {
    const kind = detectSocialKind(text);
    if (kind === 'meta') {
      return { intent: 'meta', reason: 'Asking about Wingman capabilities — template reply' };
    }
    return { intent: 'social', reason: 'Short social message — template reply' };
  }

  if (looksLikeMetaAsk(text)) {
    return { intent: 'meta', reason: 'Asking about Wingman capabilities — template reply' };
  }

  if (looksLikeMemoryAsk(text)) {
    return { intent: 'memory', reason: 'Asking about prior conversation — memory / RAG' };
  }

  const flowHints = input.flowHints ?? [];
  if (input.flowMatchScore != null && input.flowMatchScore >= 0.28) {
    return { intent: 'flow', reason: 'Nearest flow in memory' };
  }
  if (flowHints.length && text.length >= 4) {
    const blob = text.toLowerCase();
    const hit = flowHints.find((f) => {
      const toks = `${f.name} ${f.description}`
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 3);
      const hits = toks.filter((w) => blob.includes(w)).length;
      return hits >= 2 || blob.includes(f.name.replace(/_/g, ' '));
    });
    if (hit) {
      return { intent: 'flow', reason: `Matches flow “${hit.name}”` };
    }
  }

  if (
    /\b(ocr|extract text|read (the |this )?(text|screenshot)|what('?s| is) (written|the text))\b/i.test(text)
  ) {
    return { intent: 'ocr', reason: 'Asked to extract text from an image' };
  }

  if (
    /\b(this (image|photo|picture|screenshot|pic)|what('?s| is) in (the|this) (image|photo|picture)|look at (the|this) (image|photo|picture)|describe (the|this) (image|photo|picture)|what do you see)\b/i.test(
      text,
    )
  ) {
    return { intent: 'vision', reason: 'Message is about an image — vision model' };
  }

  if (looksLikeWeatherAsk(text)) {
    return { intent: 'tools', reason: 'Weather — model chooses get_weather' };
  }

  if (/\b(todo(?:s| list| items)?|to-do|task list|checklist)\b/i.test(text)) {
    return { intent: 'tools', reason: 'Todo / list — use a matching tool' };
  }

  if (looksLikeLiveFact(text)) {
    return { intent: 'web_search', reason: 'Looks like a live web lookup' };
  }

  const hints = input.toolHints ?? [];
  if (input.toolMatchScore != null && input.toolMatchScore >= 0.3) {
    return { intent: 'tools', reason: 'Nearest tools in memory' };
  }

  if (hints.length && text.length >= 8) {
    const blob = text.toLowerCase();
    const hit = hints.find((t) => {
      const tokens = `${t.name} ${t.description}`
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length > 3);
      const hits = tokens.filter((w) => blob.includes(w)).length;
      return hits >= 2 || blob.includes(t.name.replace(/_/g, ' '));
    });
    if (hit) {
      return { intent: 'tools', reason: `Matches tool “${hit.name}”` };
    }
  }

  if (
    /\b(show (me )?(the )?map|where am i|near me|nearby|directions|navigate|my location|drop a pin|open (this |the )?url|share (this|my)|copy to clipboard|set a reminder|notify me)\b/i.test(
      text,
    )
  ) {
    return { intent: 'tools', reason: 'Looks like a device / map action' };
  }

  if (
    /```/.test(text) ||
    /\b(typescript|javascript|python|rust|sql|regex|refactor|write (a |the )?function|implement|stack trace|compile error)\b/i.test(
      text,
    )
  ) {
    return { intent: 'code', reason: 'Code / programming — instruct chat model' };
  }

  if (isCreativeIntent(text)) {
    return { intent: 'heavy', reason: 'Long-form or detailed prompt — larger chat model' };
  }

  if (looksLikeFactualAsk(text)) {
    return { intent: 'factual', reason: 'Factual question — evidence required' };
  }

  return { intent: 'chat', reason: 'Everyday chat' };
}

export function isActionIntent(intent: TurnIntent): boolean {
  return intent === 'tools' || intent === 'web_search' || intent === 'flow';
}
