import type { CapabilityBlock, CapabilityDefinition } from '@/lib/capabilities/schema';
import { snakeFlowName } from '@/lib/flows/schema';
import { snakeName } from '@/lib/tools/types';

/** Structural signals from the user's words — no app/service names. */
export type DraftIntent = {
  needsLookup: boolean;
  needsReasoning: boolean;
  needsOpenLink: boolean;
  needsCompose: boolean;
  needsShare: boolean;
  needsCopy: boolean;
  multiStep: boolean;
};

export function analyzeDraftIntent(prompt: string): DraftIntent {
  const q = prompt.toLowerCase();
  const needsLookup = /\b(find|search|look up|lookup|fetch|get|latest|news|score|price|who|what|which|where)\b/.test(q);
  const needsOpenLink = /\b(open|launch|go to|visit|navigate|plays?|watch|start)\b/.test(q);
  const needsCompose = /\b(draft|compose|write|reply|respond)\b/.test(q);
  const needsShare = /\b(send|share|text|message|email|e-mail|mail|forward|tell|notify)\b/.test(q);
  const needsCopy = /\b(copy|clipboard|paste)\b/.test(q);
  const needsReasoning =
    /\b(particular|specific|best|match|pick|choose|filter|summarize|decide|whatever|whoever|whichever)\b/.test(q) ||
    needsCompose ||
    (needsOpenLink && needsShare) ||
    (needsLookup && (needsOpenLink || needsShare));
  const multiStep =
    /\b(and then|then|after that|before|step)\b/.test(q) ||
    /\band\b/.test(q) ||
    [needsLookup, needsReasoning, needsOpenLink, needsShare, needsCompose].filter(Boolean).length >= 2;

  return { needsLookup, needsReasoning, needsOpenLink, needsCompose, needsShare, needsCopy, multiStep };
}

function llmResolveBlock(priorVar: string | null): CapabilityBlock {
  const context = priorVar ? `\n\nContext:\n\${${priorVar}}` : '';
  return {
    id: 'llm',
    kind: 'llm',
    config: {
      instructions: `User request: "\${input}"${context}\n\nProduce ONLY the value the next step needs (URL, deep link, message body, phone number, etc.). No explanation.`,
      resultVar: 'resolved',
    },
  };
}

/**
 * Generic starter when the on-device LLM is unavailable — composes blocks from intent shape,
 * not from named apps (YouTube, WhatsApp, …).
 */
export function fallbackDraft(prompt: string): CapabilityDefinition {
  const q = prompt.trim();
  const intent = analyzeDraftIntent(q);
  const needsLookup = intent.needsLookup || (intent.needsReasoning && intent.needsOpenLink);
  const blocks: CapabilityBlock[] = [];
  let id = 0;
  const nextId = () => `b${++id}`;

  let priorVar: string | null = null;

  if (needsLookup) {
    blocks.push({
      id: nextId(),
      kind: 'web_search',
      config: { query: '${input}', resultVar: 'searchResults' },
    });
    priorVar = 'searchResults';
  }

  const needsLlm =
    intent.needsReasoning ||
    intent.needsCompose ||
    (intent.multiStep && (intent.needsOpenLink || intent.needsShare)) ||
    (priorVar != null && (intent.needsOpenLink || intent.needsShare));

  if (needsLlm) {
    blocks.push({ ...llmResolveBlock(priorVar), id: nextId() });
    priorVar = 'resolved';
  }

  if (intent.needsOpenLink) {
    blocks.push({
      id: nextId(),
      kind: 'open_url',
      config: { url: priorVar === 'resolved' ? '${resolved}' : 'https://' },
    });
  } else if (intent.needsShare) {
    blocks.push({
      id: nextId(),
      kind: 'share',
      config: { text: priorVar === 'resolved' ? '${resolved}' : '${input}' },
    });
  } else if (intent.needsCopy) {
    blocks.push({
      id: nextId(),
      kind: 'clipboard',
      config: { text: priorVar === 'resolved' ? '${resolved}' : '${input}' },
    });
  }

  if (!blocks.length) {
    blocks.push({ id: nextId(), kind: 'web_search', config: { query: '${input}' } });
  }

  const kind = blocks.some((b) => b.kind === 'llm') || blocks.length >= 3 ? 'flow' : 'recipe';

  return {
    id: kind === 'flow' ? `flow-${Date.now()}` : `tool-${Date.now()}`,
    name: kind === 'flow' ? snakeFlowName(q.slice(0, 48)) : snakeName(q.slice(0, 48)),
    description: q.slice(0, 200),
    enabled: true,
    kind,
    variables: [{ name: 'input', description: 'What the user asked for', defaultValue: '' }],
    blocks,
    examples: [{ prompt: q.slice(0, 200), call: '{}' }],
    updatedAt: Date.now(),
    cloudId: null,
    needsNetwork: blocks.some((b) => ['http', 'web_search', 'scrape', 'llm'].includes(b.kind)),
  };
}
