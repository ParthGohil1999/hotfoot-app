import { describe, expect, it, vi, beforeEach } from 'vitest';

import { parseCapabilityDraft } from '@/lib/capabilities/nl-parse';

const VALID_DRAFT = {
  name: 'test_flow',
  description: 'Test flow',
  kind: 'flow',
  variables: [{ name: 'input', description: 'x' }],
  blocks: [{ id: 'b1', kind: 'open_url', config: { url: 'https://example.com' } }],
  examples: [{ prompt: 'test it', call: '{}' }],
};

describe('draftCapabilityViaCloud', () => {
  beforeEach(() => {
    vi.resetModules();
  });

  it('parses callable response into CapabilityDefinition', async () => {
    vi.doMock('@/lib/firebase/auth', () => ({
      firebaseAuthReady: () => true,
      waitForFirebaseAuth: async () => ({ uid: 'u1' }),
    }));
    vi.doMock('@/lib/firebase/app', () => ({
      getFirebaseFunctions: () => ({}),
    }));
    vi.doMock('firebase/functions', () => ({
      httpsCallable: () => async () => ({
        data: { draft: VALID_DRAFT, model: 'gemini-2.5-flash', citations: ['https://a.com'] },
      }),
    }));

    const { draftCapabilityViaCloud } = await import('@/lib/capabilities/nl-cloud');
    const out = await draftCapabilityViaCloud('test prompt', {
      queries: ['q'],
      snippets: [],
      hadKey: true,
      truncated: false,
    });
    expect(out.ok).toBe(true);
    if (out.ok) {
      expect(out.draft.name).toBe('test_flow');
      expect(out.model).toBe('gemini-2.5-flash');
    }
  });

  it('requires firebase config', async () => {
    vi.doMock('@/lib/firebase/auth', () => ({
      firebaseAuthReady: () => false,
      waitForFirebaseAuth: async () => null,
    }));
    const { draftCapabilityViaCloud } = await import('@/lib/capabilities/nl-cloud');
    const out = await draftCapabilityViaCloud('x', {
      queries: [],
      snippets: [],
      hadKey: false,
      truncated: false,
    });
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.needsFirebase).toBe(true);
  });
});

describe('parseCapabilityDraft cloud payload', () => {
  it('accepts gemini-shaped draft', () => {
    const d = parseCapabilityDraft(JSON.stringify(VALID_DRAFT), 'test prompt');
    expect(d?.kind).toBe('flow');
    expect(d?.blocks[0]?.kind).toBe('open_url');
  });
});
