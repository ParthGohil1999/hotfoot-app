import { describe, expect, it } from 'vitest';
import { activeDownloadCount, activeDownloadSlugs } from '@/lib/models/download-count';

describe('activeDownloadSlugs', () => {
  it('dedupes progress entries with queue active and queued', () => {
    const progress = {
      'hammer2-0-5b-q': { fraction: 0.1 },
      'hammer2-0-5b': { fraction: 0 },
    };
    const queue = { active: 'hammer2-0-5b-q', queued: ['hammer2-0-5b'] };
    expect(activeDownloadSlugs(progress, queue).sort()).toEqual(['hammer2-0-5b', 'hammer2-0-5b-q']);
    expect(activeDownloadCount(progress, queue)).toBe(2);
  });

  it('ignores completed progress entries', () => {
    const progress = { done: { fraction: 1 } };
    expect(activeDownloadCount(progress, { active: null, queued: [] })).toBe(0);
  });
});
