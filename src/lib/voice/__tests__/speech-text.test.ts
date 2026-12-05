import { describe, expect, it } from 'vitest';

import { textForSpeech } from '@/lib/voice/speech-text';

describe('textForSpeech', () => {
  it('caps very long replies', () => {
    const long = `${'alpha beta gamma delta '.repeat(120)}end`;
    const out = textForSpeech(long);
    expect(out.length).toBeLessThanOrEqual(850);
    expect(out).toContain('See chat for the full answer');
  });

  it('strips markdown-ish clutter', () => {
    const out = textForSpeech('**Hello** world.');
    expect(out).toContain('Hello');
  });
});
