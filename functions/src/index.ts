import { initializeApp } from 'firebase-admin/app';
import { getFirestore, FieldValue } from 'firebase-admin/firestore';
import { onCall, HttpsError } from 'firebase-functions/v2/https';
import { defineSecret } from 'firebase-functions/params';

import { callGeminiDraft } from './gemini.js';
import type { DraftRequest } from './capability-schema.js';

initializeApp();

const geminiApiKey = defineSecret('GEMINI_API_KEY');
const DAILY_DRAFT_LIMIT = 20;

function todayKey(): string {
  return new Date().toISOString().slice(0, 10);
}

async function checkRateLimit(uid: string): Promise<void> {
  const db = getFirestore();
  const ref = db.doc(`draftUsage/${uid}`);
  const snap = await ref.get();
  const day = todayKey();
  const count = snap.exists ? Number(snap.data()?.[day] ?? 0) : 0;
  if (count >= DAILY_DRAFT_LIMIT) {
    throw new HttpsError('resource-exhausted', `Daily cloud draft limit (${DAILY_DRAFT_LIMIT}) reached.`);
  }
  await ref.set({ [day]: FieldValue.increment(1), updatedAt: FieldValue.serverTimestamp() }, { merge: true });
}

function validateRequest(data: unknown): DraftRequest {
  if (!data || typeof data !== 'object') {
    throw new HttpsError('invalid-argument', 'Missing request body.');
  }
  const o = data as Record<string, unknown>;
  const prompt = typeof o.prompt === 'string' ? o.prompt.trim() : '';
  if (!prompt || prompt.length > 2000) {
    throw new HttpsError('invalid-argument', 'prompt required (max 2000 chars).');
  }
  const blockCatalog = Array.isArray(o.blockCatalog) ? o.blockCatalog : [];
  if (!blockCatalog.length) {
    throw new HttpsError('invalid-argument', 'blockCatalog required.');
  }
  const research = o.research as DraftRequest['research'] | undefined;
  return {
    prompt,
    blockCatalog: blockCatalog.map((b) => {
      const row = b as Record<string, unknown>;
      return { kind: String(row.kind ?? ''), blurb: String(row.blurb ?? '') };
    }),
    research: research
      ? {
          queries: Array.isArray(research.queries) ? research.queries.map(String) : [],
          answer: research.answer ? String(research.answer) : undefined,
          snippets: Array.isArray(research.snippets)
            ? research.snippets.map((s) => {
                const sn = s as Record<string, unknown>;
                return {
                  title: String(sn.title ?? ''),
                  url: String(sn.url ?? ''),
                  text: String(sn.text ?? '').slice(0, 500),
                };
              })
            : [],
        }
      : undefined,
  };
}

export const draftCapability = onCall({ secrets: [geminiApiKey], maxInstances: 10 }, async (request) => {
  if (!request.auth?.uid) {
    throw new HttpsError('unauthenticated', 'Sign in to use cloud drafting.');
  }
  await checkRateLimit(request.auth.uid);
  const req = validateRequest(request.data);
  const key = geminiApiKey.value();
  if (!key) {
    throw new HttpsError('failed-precondition', 'GEMINI_API_KEY not configured.');
  }
  try {
    const { draft, model } = await callGeminiDraft(key, req);
    const citations = req.research?.snippets?.map((s) => s.url).filter(Boolean);
    return { draft, model, citations };
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    console.error('[draftCapability]', msg);
    throw new HttpsError('internal', msg.slice(0, 480));
  }
});
