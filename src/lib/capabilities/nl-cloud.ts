import { httpsCallable } from 'firebase/functions';

import { blockCatalogForCloud } from '@/lib/capabilities/nl-schema';
import { parseCapabilityDraft } from '@/lib/capabilities/nl-parse';
import type { CapabilityDefinition } from '@/lib/capabilities/schema';
import type { DraftResearchContext } from '@/lib/capabilities/nl-research';
import { firebaseAuthReady, waitForFirebaseAuth } from '@/lib/firebase/auth';
import { getFirebaseFunctions } from '@/lib/firebase/app';
import { logDraft } from '@/lib/log';

export type CloudDraftResult =
  | { ok: true; draft: CapabilityDefinition; model: string; citations?: string[] }
  | { ok: false; error: string; needsAuth?: boolean; needsFirebase?: boolean };

export async function draftCapabilityViaCloud(
  prompt: string,
  research: DraftResearchContext,
): Promise<CloudDraftResult> {
  if (!firebaseAuthReady()) {
    logDraft('cloud skip', { reason: 'Firebase not configured' });
    return { ok: false, error: 'Firebase is not configured.', needsFirebase: true };
  }

  const user = await waitForFirebaseAuth();
  if (!user) {
    logDraft('cloud skip', { reason: 'not signed in' });
    return { ok: false, error: 'Sign in to use cloud drafting.', needsAuth: true };
  }

  try {
    logDraft('cloud calling', { uid: user.uid.slice(0, 8), snippets: research.snippets.length });
    const t0 = Date.now();
    const fn = httpsCallable<
      {
        prompt: string;
        research?: {
          queries: string[];
          answer?: string;
          snippets: { title: string; url: string; text: string }[];
        };
        blockCatalog: { kind: string; blurb: string }[];
      },
      { draft: Record<string, unknown>; model: string; citations?: string[] }
    >(getFirebaseFunctions(), 'draftCapability');

    const { data } = await fn({
      prompt: prompt.trim(),
      research: {
        queries: research.queries,
        answer: research.answer,
        snippets: research.snippets,
      },
      blockCatalog: blockCatalogForCloud(),
    });

    const parsed = parseCapabilityDraft(JSON.stringify(data.draft), prompt);
    if (!parsed) {
      logDraft('cloud validation fail', { model: data.model, ms: Date.now() - t0 });
      return { ok: false, error: 'Cloud draft failed validation.' };
    }

    logDraft('cloud ok', {
      model: data.model,
      ms: Date.now() - t0,
      blocks: parsed.blocks.length,
      citations: data.citations?.length ?? 0,
    });
    return {
      ok: true,
      draft: parsed,
      model: data.model,
      citations: data.citations,
    };
  } catch (e) {
    const msg = firebaseCallableError(e);
    logDraft('cloud error', { error: msg.slice(0, 200) });
    if (/unauthenticated/i.test(msg)) {
      return { ok: false, error: 'Sign in to use cloud drafting.', needsAuth: true };
    }
    if (/resource-exhausted/i.test(msg)) {
      return { ok: false, error: 'Daily cloud draft limit reached. Try again tomorrow.' };
    }
    return { ok: false, error: msg };
  }
}

export function cloudDraftAvailable(): boolean {
  return firebaseAuthReady();
}

function firebaseCallableError(e: unknown): string {
  if (e && typeof e === 'object') {
    const fe = e as { message?: string; details?: unknown; code?: string };
    const detail = typeof fe.details === 'string' ? fe.details : undefined;
    if (detail && detail !== fe.message) return detail;
    if (fe.message) return fe.message;
    if (fe.code) return fe.code;
  }
  return e instanceof Error ? e.message : String(e);
}
