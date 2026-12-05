import { describe, expect, it } from 'vitest';
import { soleAllowedFlowId, soleAllowedFlowKey } from '@/lib/schedule/force-flow';

describe('soleAllowedFlowId', () => {
  it('returns flow id when exactly one flow skill is allowed', () => {
    expect(soleAllowedFlowId(['flow:abc-123', 'recipe:weather'])).toBe('abc-123');
    expect(soleAllowedFlowKey(['flow:abc-123'])).toBe('flow:abc-123');
  });

  it('returns undefined when zero or multiple flows', () => {
    expect(soleAllowedFlowId([])).toBeUndefined();
    expect(soleAllowedFlowId(['recipe:weather'])).toBeUndefined();
    expect(soleAllowedFlowId(['flow:a', 'flow:b'])).toBeUndefined();
  });
});
