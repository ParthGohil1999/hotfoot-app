import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/tools/web-search', () => ({
  tavilyResearch: vi
    .fn()
    .mockResolvedValueOnce({
      ok: true,
      query: 'q1',
      snippets: [{ title: 'A', url: 'https://a.com', text: 'one' }],
    })
    .mockResolvedValueOnce({
      ok: true,
      query: 'q2',
      snippets: [{ title: 'B', url: 'https://b.com', text: 'two' }],
    }),
}));

import { buildResearchQueries, researchForDraft } from '@/lib/capabilities/nl-research';

describe('buildResearchQueries', () => {
  it('builds generic queries without app names', () => {
    const q = buildResearchQueries('open gmail and draft a mail');
    expect(q).toHaveLength(2);
    expect(q[0]).toContain('deep link');
    expect(q[1]).toContain('API documentation');
  });
});

describe('researchForDraft', () => {
  it('merges tavily results', async () => {
    const { context } = await researchForDraft('play video on youtube');
    expect(context.snippets.length).toBeGreaterThanOrEqual(1);
    expect(context.hadKey).toBe(true);
  });
});
