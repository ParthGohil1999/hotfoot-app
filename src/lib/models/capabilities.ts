import type { ModelCard, ModelKind } from '@/lib/inference/types';
import { STARTER_MODELS } from '@/lib/models/et-catalog';

type KnowledgePolicy = 'none' | 'rag' | 'web' | 'rag_or_web';

export type ModelNeed = 'llm' | 'vlm' | 'tools' | 'stt' | 'ocr' | 't2i' | 'classify' | 'detect';

/** `micro` = sub-1B (tiny). `capable` = 1B+ on-device chat. */
export type ChatTier = 'micro' | 'capable';

export const SUGGEST_SLUG: Record<ModelNeed, string> = {
  llm: 'lfm2-5-350m-q',
  vlm: 'lfm2-5-vl-450m-q',
  tools: 'hammer2-0-5b-q',
  stt: 'whisper-tiny-en',
  ocr: 'ocr-craft',
  t2i: 'bk-sdm-256',
  classify: 'efficientnet-v2-s',
  detect: 'yolo26n',
};

export function suggestForNeed(need: ModelNeed): ModelCard {
  const slug = SUGGEST_SLUG[need];
  const card = STARTER_MODELS.find((m) => m.slug === slug && !m.unavailableReason);
  if (card) return card;
  const fallback = STARTER_MODELS.find((m) => {
    if (m.unavailableReason) return false;
    if (need === 'tools') return /hammer/i.test(m.slug);
    if (need === 'vlm') return m.kind === 'vlm';
    if (need === 'stt') return m.kind === 'stt';
    if (need === 'ocr') return m.kind === 'ocr';
    if (need === 't2i') return m.kind === 't2i';
    if (need === 'classify') return m.kind === 'classify';
    if (need === 'detect') return m.kind === 'detect';
    return m.kind === 'llm';
  });
  return (
    fallback ?? {
      slug,
      name: slug,
      kind: 'llm',
      sizeMb: 0,
      minRamGb: 4,
    }
  );
}

/** Parse approximate parameter count (billions) from catalog slug. */
export function chatParamBillions(slug: string): number | null {
  const s = slug.toLowerCase();
  const hyMatches = [...s.matchAll(/(\d+)-(\d+)b/g)];
  if (hyMatches.length) {
    const [, aStr, bStr] = hyMatches[hyMatches.length - 1]!;
    const a = Number(aStr);
    const b = Number(bStr);
    const hyVal = a === 0 ? b / (b >= 10 ? 100 : 10) : a + b / (b >= 10 ? 100 : 10);
    // llama3-2-1b → 2-1b would misread as 2.1B; trailing -1b is the real size.
    const tail = s.match(/-(\d+)b(?:[-_.q]|$)/);
    if (tail && Number(tail[1]) < a) return Number(tail[1]);
    return hyVal;
  }
  const plain = s.match(/-(\d+)b(?:[-_.q]|$)/);
  if (plain) return Number(plain[1]);
  const m = s.match(/(\d+)m(?:[-_.q]|$)/);
  if (m) return Number(m[1]) / 1000;
  return null;
}

/** Sub-1B chat models — templates, clamps, evidence-first factual path. */
export function isTinyChat(slug: string): boolean {
  const params = chatParamBillions(slug);
  if (params != null) return params < 1;
  return sizeMb(slug) > 0 && sizeMb(slug) < 900;
}

export function modelTier(slug: string): ChatTier {
  return isTinyChat(slug) ? 'micro' : 'capable';
}

/** Sub-1B models — hide stream, clamp replies, skip open factual generation. */
export function isUnreliableChatModel(slug: string): boolean {
  return modelTier(slug) !== 'capable';
}

export function canGenerativeChat(
  slug: string,
  opts?: { knowledge?: KnowledgePolicy; allowGenerative?: boolean },
): boolean {
  if (opts?.allowGenerative === false) return false;
  if (opts?.knowledge && opts.knowledge !== 'none') return modelTier(slug) === 'capable';
  return modelTier(slug) === 'capable';
}

/** Hide streamed draft until grounding passes. */
export function needsVerifiedBubble(
  slug: string,
  opts?: { memoryTurn?: boolean; hasToolFact?: boolean; knowledge?: KnowledgePolicy },
): boolean {
  return shouldHideStream(slug, { knowledge: opts?.knowledge ?? (opts?.memoryTurn ? 'rag' : 'none') });
}

export function shouldHideStream(
  slug: string,
  opts?: { knowledge?: KnowledgePolicy; intent?: string },
): boolean {
  if (modelTier(slug) !== 'capable') return true;
  const k = opts?.knowledge ?? 'none';
  if (k !== 'none') return true;
  if (opts?.intent === 'memory' || opts?.intent === 'factual' || opts?.intent === 'web_search') return true;
  return false;
}

export function isHammer(slug: string): boolean {
  return /hammer/i.test(slug);
}

/** Sub-1B chat models are poor at structured tool calls — route direct tool execution instead. */
export function isReliableToolModel(slug: string): boolean {
  if (/hammer|qwen2-5|llama3-2/i.test(slug)) return true;
  if (isTinyChat(slug)) return false;
  return /qwen3/i.test(slug);
}

/** Chat templates that can emit tool JSON. Hammer first; others are fallbacks. */
export function isToolCapable(slug: string): boolean {
  return /hammer|qwen2-5|llama3-2|qwen3/i.test(slug);
}

export function toolSchemaType(slug: string): 'dict' | 'object' {
  return isHammer(slug) ? 'dict' : 'object';
}

export function isInstructChat(slug: string): boolean {
  return /qwen|instruct|phi|lfm2-5-1/i.test(slug);
}

export function kindForNeed(need: ModelNeed): ModelKind {
  switch (need) {
    case 'vlm':
      return 'vlm';
    case 'stt':
      return 'stt';
    case 'ocr':
      return 'ocr';
    case 't2i':
      return 't2i';
    case 'classify':
      return 'classify';
    case 'detect':
      return 'detect';
    default:
      return 'llm';
  }
}

export function sizeMb(slug: string): number {
  return STARTER_MODELS.find((m) => m.slug === slug)?.sizeMb ?? 9999;
}

export function smallestBySize<T extends { slug: string }>(rows: T[]): T | undefined {
  return [...rows].sort((a, b) => sizeMb(a.slug) - sizeMb(b.slug))[0];
}

export function largestBySize<T extends { slug: string }>(rows: T[]): T | undefined {
  return [...rows].sort((a, b) => sizeMb(b.slug) - sizeMb(a.slug))[0];
}
