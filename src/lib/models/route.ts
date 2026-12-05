import type { TurnFile, TurnIntent } from '@/lib/intent/detect';
import { detectTurnIntent, isActionIntent } from '@/lib/intent/detect';
import {
  isInstructChat,
  isTinyChat,
  isToolCapable,
  largestBySize,
  modelTier,
  sizeMb,
  smallestBySize,
} from '@/lib/models/capabilities';
import { cardForSlug } from '@/lib/models/prefs';

export type ChatInstalled = { slug: string; kind: 'llm' | 'vlm'; path: string };

export type AuxInstalled = { slug: string; kind: string };

export type ChatRoute = {
  slug: string;
  kind: 'llm' | 'vlm';
  name: string;
  auto: boolean;
  pill: string;
  reason: string;
  intent: TurnIntent;
  prepass?: 'stt' | 'docs' | 'ocr';
  /** Set when Auto cannot run this turn until the user Gets a catalog model. */
  need?: import('@/lib/models/capabilities').ModelNeed;
};

export type ChatTask = TurnIntent;

export function modelDisplayName(slug: string): string {
  return (cardForSlug(slug)?.name ?? slug).replace(/\s+quantized$/i, '');
}

function pickToolModel(installed: ChatInstalled[]): ChatInstalled | undefined {
  const hammers = installed.filter((r) => /hammer/i.test(r.slug));
  if (hammers.length) return smallestBySize(hammers);
  const qwen25 = installed.filter((r) => /qwen2-5/i.test(r.slug));
  if (qwen25.length) return smallestBySize(qwen25);
  const llama = installed.filter((r) => /llama3-2/i.test(r.slug) && r.kind === 'llm');
  if (llama.length) return smallestBySize(llama);
  const qwen3 = installed.filter((r) => /qwen3/i.test(r.slug) && r.kind === 'llm');
  return smallestBySize(qwen3);
}

function instruct(rows: ChatInstalled[]): ChatInstalled | undefined {
  const hit = rows.filter((r) => isInstructChat(r.slug) && r.kind === 'llm');
  return largestBySize(hit) ?? largestBySize(rows.filter((r) => r.kind === 'llm'));
}

function everyday(rows: ChatInstalled[]): ChatInstalled | undefined {
  const llms = rows.filter((r) => r.kind === 'llm');
  const decent = llms.filter((r) => !isTinyChat(r.slug));
  const chatty = decent.filter((r) => !/hammer/i.test(r.slug));
  return smallestBySize(chatty) ?? smallestBySize(decent) ?? smallestBySize(llms);
}

function finished(
  chosen: ChatInstalled | undefined,
  opts: { auto: boolean; intent: TurnIntent; reason: string; prepass?: ChatRoute['prepass']; need?: ChatRoute['need'] },
): ChatRoute {
  if (!chosen) {
    return {
      slug: '',
      kind: opts.intent === 'vision' || opts.intent === 'ocr' ? 'vlm' : 'llm',
      name: '',
      auto: opts.auto,
      pill: opts.auto ? 'Auto' : '',
      reason: opts.reason,
      intent: opts.intent,
      prepass: opts.prepass,
      need: opts.need,
    };
  }
  const name = modelDisplayName(chosen.slug);
  return {
    slug: chosen.slug,
    kind: chosen.kind,
    name,
    auto: opts.auto,
    pill: opts.auto ? 'Auto' : name,
    reason: opts.reason,
    intent: opts.intent,
    prepass: opts.prepass,
  };
}

/**
 * Auto reads the turn and picks the model that can do that job.
 * Missing capability → empty slug + `need` (caller alerts Get).
 */
export function routeChatModel(opts: {
  pref: string;
  autoSlug: string;
  text: string;
  hasImages: boolean;
  files?: TurnFile[];
  audio?: string[];
  toolHints?: { name: string; description: string }[];
  toolMatchScore?: number;
  flowHints?: { name: string; description: string }[];
  flowMatchScore?: number;
  installed: ChatInstalled[];
  aux?: AuxInstalled[];
}): ChatRoute {
  const installed = opts.installed;
  const aux = opts.aux ?? [];
  const hasStt = aux.some((a) => a.kind === 'stt');
  const hasOcr = aux.some((a) => a.kind === 'ocr' || a.kind === 'verticalOcr');
  const detected = detectTurnIntent({
    text: opts.text,
    images: opts.hasImages ? ['1'] : [],
    files: opts.files,
    audio: opts.audio,
    toolHints: opts.toolHints,
    toolMatchScore: opts.toolMatchScore,
    flowHints: opts.flowHints,
    flowMatchScore: opts.flowMatchScore,
  });
  const intent = detected.intent;

  const pinned = installed.find((c) => c.slug === opts.pref);
  if (opts.pref !== opts.autoSlug && pinned) {
    if (opts.hasImages && pinned.kind !== 'vlm') {
      return finished(undefined, {
        auto: false,
        intent: 'vision',
        reason: 'Pinned model cannot see photos',
        need: 'vlm',
      });
    }
    const name = modelDisplayName(pinned.slug);
    let prepass: ChatRoute['prepass'];
    if (intent === 'transcribe') prepass = 'stt';
    else if (intent === 'docs') prepass = 'docs';
    return {
      slug: pinned.slug,
      kind: pinned.kind,
      name,
      auto: false,
      pill: name,
      reason: 'Pinned in the model menu',
      intent,
      prepass,
      need: prepass === 'stt' && !hasStt ? 'stt' : undefined,
    };
  }

  const llms = installed.filter((c) => c.kind === 'llm');
  const vlms = installed.filter((c) => c.kind === 'vlm');

  if (intent === 'transcribe') {
    if (!hasStt) {
      return finished(undefined, {
        auto: true,
        intent,
        reason: 'Need a speech model to hear this audio',
        prepass: 'stt',
        need: 'stt',
      });
    }
    const chat = everyday(installed) ?? smallestBySize(vlms);
    return finished(chat, {
      auto: true,
      intent,
      prepass: 'stt',
      reason: chat ? 'Transcribe, then everyday chat' : detected.reason,
      need: chat ? undefined : 'llm',
    });
  }

  if (intent === 'docs') {
    const chat = everyday(installed) ?? smallestBySize(vlms);
    return finished(chat, {
      auto: true,
      intent,
      prepass: 'docs',
      reason: 'Read the file, then chat',
      need: chat ? undefined : 'llm',
    });
  }

  if (intent === 'vision') {
    const vlm = smallestBySize(vlms);
    return finished(vlm, {
      auto: true,
      intent,
      reason: vlm ? 'Photo — vision model' : 'Need a vision model for this photo',
      need: vlm ? undefined : 'vlm',
    });
  }

  if (intent === 'ocr') {
    const vlm = smallestBySize(vlms);
    if (vlm) {
      return finished(vlm, {
        auto: true,
        intent,
        reason: 'Extract text — vision model',
      });
    }
    if (hasOcr) {
      const chat = everyday(installed);
      return finished(chat, {
        auto: true,
        intent,
        prepass: 'ocr',
        reason: 'OCR the image, then chat',
        need: chat ? undefined : 'llm',
      });
    }
    return finished(undefined, {
      auto: true,
      intent,
      reason: 'Need a vision or OCR model to read this',
      need: 'ocr',
    });
  }

  if (isActionIntent(intent)) {
    const tool = pickToolModel(installed);
    if (!tool) {
      return finished(undefined, {
        auto: true,
        intent,
        reason:
          intent === 'web_search'
            ? 'Need a tool-calling model for web search'
            : 'Need a tool-calling model for this action',
        need: 'tools',
      });
    }
    const hammer = /hammer/i.test(tool.slug);
    return finished(tool, {
      auto: true,
      intent,
      reason: hammer
        ? intent === 'web_search'
          ? 'Web lookup — Hammer'
          : 'Tool-style request — Hammer'
        : 'Tool-style request — tool-capable chat model',
    });
  }

  if (intent === 'code') {
    const chosen = instruct(installed) ?? smallestBySize(vlms);
    return finished(chosen, {
      auto: true,
      intent,
      reason: 'Code / programming — instruct chat model',
      need: chosen ? undefined : 'llm',
    });
  }

  if (intent === 'heavy') {
    const chosen = largestBySize(llms) ?? smallestBySize(vlms);
    return finished(chosen, {
      auto: true,
      intent,
      reason: 'Long or detailed prompt — larger chat model',
      need: chosen ? undefined : 'llm',
    });
  }

  if (intent === 'social' || intent === 'meta') {
    const chosen = smallestBySize(llms) ?? smallestBySize(vlms);
    return finished(chosen, {
      auto: true,
      intent,
      reason:
        intent === 'meta'
          ? 'Capability question — template reply'
          : 'Social message — template reply (no LLM required)',
      need: chosen ? undefined : 'llm',
    });
  }

  if (intent === 'factual') {
    const capable = llms.filter((r) => modelTier(r.slug) === 'capable');
    const chosen = smallestBySize(capable) ?? everyday(installed) ?? smallestBySize(vlms);
    return finished(chosen, {
      auto: true,
      intent,
      reason: 'Factual question — evidence required',
      need: chosen ? undefined : 'llm',
    });
  }

  if (intent === 'memory') {
    const decent = llms.filter((r) => !isTinyChat(r.slug));
    const chosen = smallestBySize(decent) ?? everyday(installed) ?? smallestBySize(vlms);
    return finished(chosen, {
      auto: true,
      intent,
      reason: chosen && !isTinyChat(chosen.slug)
        ? 'Memory ask — RAG-grounded chat model'
        : 'Memory ask — best available chat model',
      need: chosen ? undefined : 'llm',
    });
  }

  const chosen = everyday(installed) ?? smallestBySize(vlms);
  let reason = detected.reason;
  if (chosen && isTinyChat(chosen.slug) && llms.length === 1) {
    reason = 'Everyday chat — only LLM on disk (tiny; expect weaker replies)';
  } else if (chosen && chosen.kind === 'llm' && !isTinyChat(chosen.slug)) {
    reason = 'Everyday chat — lightest solid LLM on device';
  } else if (!chosen) {
    reason = 'Need a chat model';
  }
  return finished(chosen, {
    auto: true,
    intent,
    reason,
    need: chosen ? undefined : 'llm',
  });
}

export { isToolCapable, sizeMb };
