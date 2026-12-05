import { describe, expect, it } from 'vitest';

import { detectSocialKind, pickSocialTemplate, safeRefusal } from '@/lib/inference/templates';

describe('templates', () => {
  it('detects greetings', () => {
    expect(detectSocialKind('Hiii')).toBe('greeting');
    expect(detectSocialKind('hey')).toBe('greeting');
    expect(detectSocialKind('good morning')).toBe('greeting');
  });

  it('detects casual check-ins, not encyclopedia asks', () => {
    expect(detectSocialKind("What's going on?")).toBe('checkin');
    expect(detectSocialKind("what's up")).toBe('checkin');
    expect(detectSocialKind('how are you?')).toBe('checkin');
    expect(detectSocialKind("how's it going")).toBe('checkin');
    expect(detectSocialKind('hey whats up')).toBe('checkin');
    expect(detectSocialKind("what's going on in Ukraine")).toBeNull();
    expect(detectSocialKind('what is pentosec?')).toBeNull();
  });

  it('detects thanks and ack', () => {
    expect(detectSocialKind('thank you')).toBe('thanks');
    expect(detectSocialKind('ok')).toBe('ack');
  });

  it('detects bye', () => {
    expect(detectSocialKind('bye')).toBe('bye');
  });

  it('detects meta capability asks', () => {
    expect(detectSocialKind('What can you do for me?')).toBe('meta');
  });

  it('returns null for long or factual messages', () => {
    expect(detectSocialKind('what is the weather in Boston tomorrow')).toBeNull();
  });

  it('picks stable template for seed', () => {
    const a = pickSocialTemplate('greeting', 'Hiii');
    const b = pickSocialTemplate('greeting', 'Hiii');
    expect(a).toBe(b);
    expect(a.length).toBeGreaterThan(8);
  });

  it('safe refusal strings are non-empty', () => {
    expect(safeRefusal('no_memory').length).toBeGreaterThan(10);
    expect(safeRefusal('no_context').length).toBeGreaterThan(10);
  });
});
