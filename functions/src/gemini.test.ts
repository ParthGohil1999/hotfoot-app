import { describe, expect, it, vi, afterEach } from 'vitest';

import { buildCloudSystemPrompt, normalizeGeminiDraft } from './capability-schema.js';

describe('normalizeGeminiDraft', () => {
  it('converts configEntries to config', () => {
    const out = normalizeGeminiDraft({
      name: 'x',
      blocks: [{ id: 'b1', kind: 'open_url', configEntries: [{ key: 'url', value: 'https://a.com' }] }],
    });
    const block = (out.blocks as Record<string, unknown>[])[0];
    expect(block.config).toEqual({ url: 'https://a.com' });
    expect(block.configEntries).toBeUndefined();
  });
});

describe('buildCloudSystemPrompt', () => {
  it('mentions flows and research', () => {
    const p = buildCloudSystemPrompt();
    expect(p).toContain('flow');
    expect(p).toContain('research');
  });
});

describe('callGeminiDraft', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('parses structured JSON from Gemini', async () => {
    const draft = {
      name: 'open_gmail_draft',
      description: 'Open Gmail compose',
      kind: 'flow',
      variables: [{ name: 'input' }],
      blocks: [
        {
          id: 'b1',
          kind: 'open_url',
          configEntries: [{ key: 'url', value: 'https://mail.google.com' }],
        },
      ],
      examples: [{ prompt: 'draft email', call: '{}' }],
    };
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => ({
        ok: true,
        status: 200,
        text: async () =>
          JSON.stringify({
            candidates: [{ content: { parts: [{ text: JSON.stringify(draft) }] } }],
          }),
      })) as unknown as typeof fetch,
    );

    const { callGeminiDraft } = await import('./gemini.js');
    const out = await callGeminiDraft('test-key', {
      prompt: 'open gmail and draft a mail',
      blockCatalog: [{ kind: 'open_url', blurb: 'Open a link' }],
    });
    expect(out.draft.name).toBe('open_gmail_draft');
    expect(out.model).toBe('gemini-3.6-flash');
  });
});
