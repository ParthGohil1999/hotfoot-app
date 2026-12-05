import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/inference', () => ({
  getInferenceEngine: () => ({
    isNativeAvailable: false,
    isLoaded: () => false,
  }),
}));

vi.mock('@/lib/models/load', () => ({
  ensureLocalModelsLoaded: vi.fn(),
}));

vi.mock('@/lib/capabilities/nl-cloud', () => ({
  cloudDraftAvailable: () => true,
  draftCapabilityViaCloud: async () => ({
    ok: true,
    draft: {
      name: 'cloud_draft',
      description: 'From cloud',
      kind: 'flow',
      variables: [{ name: 'input', description: 'User request' }],
      blocks: [{ id: 'b1', kind: 'open_url', config: { url: 'https://example.com' } }],
      examples: [{ prompt: 'test', call: '{}' }],
    },
    model: 'gemini-2.5-flash',
  }),
}));

vi.mock('@/lib/capabilities/nl-research', () => ({
  researchForDraft: async () => ({
    context: { queries: ['q'], snippets: [], hadKey: true, truncated: false },
    formatted: '',
  }),
}));

import { draftCapabilityFromText } from '@/lib/capabilities/nl-create';

describe('draftCapabilityFromText cascade', () => {
  it('uses cloud when local unavailable', async () => {
    const result = await draftCapabilityFromText('open gmail and draft a mail');
    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.source).toBe('cloud');
      expect(result.cloudModel).toBe('gemini-2.5-flash');
    }
  });
});
