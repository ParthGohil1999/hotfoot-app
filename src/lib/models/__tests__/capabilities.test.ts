import { describe, expect, it } from 'vitest';

import { chatParamBillions, isTinyChat, modelTier } from '@/lib/models/capabilities';

describe('chatParamBillions', () => {
  it('parses M and B slugs', () => {
    expect(chatParamBillions('lfm2-5-350m-q')).toBeCloseTo(0.35);
    expect(chatParamBillions('qwen3-0-6b-q')).toBeCloseTo(0.6);
    expect(chatParamBillions('qwen3-1-7b-q')).toBeCloseTo(1.7);
    expect(chatParamBillions('lfm2-5-1-2b-q')).toBeCloseTo(1.2);
    expect(chatParamBillions('llama3-2-1b-q')).toBeCloseTo(1);
    expect(chatParamBillions('hammer2-0-5b-q')).toBeCloseTo(0.5);
    expect(chatParamBillions('qwen3-5-0-8b-q')).toBeCloseTo(0.8);
  });
});

describe('modelTier threshold', () => {
  it('uses 1B as the tiny/capable boundary', () => {
    expect(isTinyChat('qwen3-0-6b-q')).toBe(true);
    expect(isTinyChat('qwen3-1-7b-q')).toBe(false);
    expect(modelTier('qwen3-0-6b-q')).toBe('micro');
    expect(modelTier('qwen3-1-7b-q')).toBe('capable');
  });
});
