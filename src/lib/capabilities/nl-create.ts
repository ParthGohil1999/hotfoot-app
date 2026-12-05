import { getInferenceEngine } from '@/lib/inference';
import { stripThink } from '@/lib/inference/guardrails';
import { blocksForKind } from '@/lib/capabilities/blocks';
import { draftCapabilityViaCloud, cloudDraftAvailable } from '@/lib/capabilities/nl-cloud';
import { fallbackDraft } from '@/lib/capabilities/nl-drafts';
import { parseCapabilityDraft } from '@/lib/capabilities/nl-parse';
import { buildDraftSystemPrompt, DRAFT_REPAIR_USER } from '@/lib/capabilities/nl-prompt';
import { researchForDraft } from '@/lib/capabilities/nl-research';
import type { CapabilityDefinition } from '@/lib/capabilities/schema';
import { logDraft } from '@/lib/log';
import { ensureLocalModelsLoaded } from '@/lib/models/load';

export type DraftSource = 'llm' | 'cloud' | 'fallback';

export type DraftStatus = 'loading_model' | 'drafting_local' | 'researching' | 'drafting_cloud';

export type DraftResult =
  | {
      ok: true;
      draft: CapabilityDefinition;
      source: DraftSource;
      llmNote?: string;
      cloudModel?: string;
      researchSkipped?: boolean;
      citations?: string[];
    }
  | { ok: false; source: 'unavailable'; error: string; needsModel?: boolean; needsAuth?: boolean };

function chatModelReady(): boolean {
  const engine = getInferenceEngine();
  return engine.isLoaded('llm') || engine.isLoaded('vlm');
}

async function completeLocalDraft(prompt: string, extraMessages: { role: 'user' | 'assistant'; content: string }[] = []) {
  const engine = getInferenceEngine();
  const blockKinds = blocksForKind('flow')
    .map((b) => b.kind)
    .join(', ');
  return engine.complete({
    messages: [
      { role: 'system', content: buildDraftSystemPrompt() },
      ...extraMessages,
      {
        role: 'user',
        content: `User request: ${prompt.trim()}\n\nAllowed block kinds: ${blockKinds}`,
      },
    ],
    options: { temperature: 0.35, topP: 0.9, maxTokens: 1200, repetitionPenalty: 1.1, contextStrategy: 'sliding' },
  });
}

async function tryLocalDraft(prompt: string): Promise<CapabilityDefinition | null> {
  const first = await completeLocalDraft(prompt);
  if (first.success) {
    const raw = stripThink(first.response ?? '');
    const draft = parseCapabilityDraft(raw, prompt);
    if (draft) {
      logDraft('local ok', { pass: 'first', chars: raw.length, blocks: draft.blocks.length });
      return draft;
    }
    logDraft('local parse fail', { pass: 'first', chars: raw.length });
  } else {
    logDraft('local complete fail', { pass: 'first', error: first.error ?? 'unknown' });
  }

  const repair = await completeLocalDraft(prompt, [
    { role: 'assistant', content: first.response ?? '' },
    { role: 'user', content: DRAFT_REPAIR_USER },
  ]);
  if (repair.success) {
    const raw = stripThink(repair.response ?? '');
    const draft = parseCapabilityDraft(raw, prompt);
    if (draft) {
      logDraft('local ok', { pass: 'repair', chars: raw.length, blocks: draft.blocks.length });
      return draft;
    }
    logDraft('local parse fail', { pass: 'repair', chars: raw.length });
  } else {
    logDraft('local complete fail', { pass: 'repair', error: repair.error ?? 'unknown' });
  }
  return null;
}

/** Draft a capability: local LLM → cloud (Tavily + Gemini) → heuristic fallback. */
export async function draftCapabilityFromText(
  prompt: string,
  onStatus?: (status: DraftStatus) => void,
): Promise<DraftResult> {
  const q = prompt.trim();
  if (!q) {
    return { ok: false, source: 'unavailable', error: 'Describe what you want first.' };
  }

  const t0 = Date.now();
  logDraft('start', { promptLen: q.length });

  const engine = getInferenceEngine();
  let localNote: string | undefined;

  if (engine.isNativeAvailable) {
    onStatus?.('loading_model');
    logDraft('local loading model');
    await ensureLocalModelsLoaded({ retryFailed: true, kinds: ['llm', 'vlm'] });
    if (chatModelReady()) {
      onStatus?.('drafting_local');
      logDraft('local drafting');
      const local = await tryLocalDraft(q);
      if (local) {
        logDraft('done', { source: 'llm', ms: Date.now() - t0, name: local.name, kind: local.kind });
        return { ok: true, draft: local, source: 'llm' };
      }
      localNote = 'Local model did not return valid capability JSON.';
      logDraft('local failed', { reason: localNote });
    } else {
      localNote = 'No on-device chat model loaded.';
      logDraft('local skipped', { reason: localNote });
    }
  } else {
    localNote = 'On-device AI unavailable.';
    logDraft('local skipped', { reason: localNote });
  }

  if (cloudDraftAvailable()) {
    logDraft('cloud available');
    onStatus?.('researching');
    const { context } = await researchForDraft(q);
    onStatus?.('drafting_cloud');
    const cloud = await draftCapabilityViaCloud(q, context);
    if (cloud.ok) {
      logDraft('done', {
        source: 'cloud',
        ms: Date.now() - t0,
        model: cloud.model,
        name: cloud.draft.name,
        kind: cloud.draft.kind,
        researchSkipped: !context.hadKey || context.snippets.length === 0,
      });
      return {
        ok: true,
        draft: cloud.draft,
        source: 'cloud',
        cloudModel: cloud.model,
        citations: cloud.citations,
        researchSkipped: !context.hadKey || context.snippets.length === 0,
      };
    }
    if (cloud.needsAuth) {
      logDraft('cloud auth required', { error: cloud.error });
      return { ok: false, source: 'unavailable', error: cloud.error, needsAuth: true };
    }
    localNote = cloud.error;
    logDraft('cloud failed', { error: cloud.error, needsFirebase: cloud.needsFirebase });
  } else {
    logDraft('cloud skipped', { reason: 'Firebase not configured' });
  }

  const draft = fallbackDraft(q);
  logDraft('done', { source: 'fallback', ms: Date.now() - t0, name: draft.name, note: localNote });
  return {
    ok: true,
    draft,
    source: 'fallback',
    llmNote: localNote ?? 'Could not reach cloud drafting.',
  };
}

export { fallbackDraft, analyzeDraftIntent } from '@/lib/capabilities/nl-drafts';
