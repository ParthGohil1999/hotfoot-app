import { describe, expect, it } from 'vitest';

import {
  extractThink,
  visibleChatReply,
  isAckOnlyReply,
  isWordSalad,
  looksLikeCapabilityRefusal,
  trimWordSalad,
  polishLongFormReply,
  capWords,
  countWords,
} from '@/lib/inference/guardrails';

describe('visibleChatReply', () => {
  it('recovers essay from think block when visible tail is trivial', () => {
    const raw =
      '<think>\nArtificial intelligence is transforming how we work and learn. It powers search, translation, and creative tools.\n</think>(';
    const { think, rest } = extractThink(raw);
    expect(think.length).toBeGreaterThan(40);
    expect(rest).toBe('(');
    expect(visibleChatReply(raw, { allowThinkFallback: true })).toContain('Artificial intelligence');
  });

  it('keeps normal visible text without think fallback', () => {
    const raw = 'Hello! Here is a short answer.';
    expect(visibleChatReply(raw, { allowThinkFallback: true })).toBe(raw);
  });

  it('parses redacted_thinking tags', () => {
    const raw = '<think>Draft paragraph one.</think>Done.';
    expect(extractThink(raw).think).toBe('Draft paragraph one.');
    expect(extractThink(raw).rest).toBe('Done.');
  });
});

describe('long-form quality', () => {
  it('detects ack-only replies', () => {
    expect(isAckOnlyReply('Sure')).toBe(true);
    expect(isAckOnlyReply('Okay,')).toBe(true);
    expect(isAckOnlyReply('Sure! Here is an essay on AI.')).toBe(false);
  });

  it('detects and trims word salad', () => {
    const salad =
      'Intro sentence about AI. Second sentence about models. reliability scalability versatility flexibility robustness transparency fairness accountability accessibility affordability sustainability compatibility interoperability innovation progression discovery exploration creativity enhancement adaptation improvement optimization refinement evolution development implementation application deployment integration maintenance monitoring';
    expect(isWordSalad(salad)).toBe(true);
    const trimmed = trimWordSalad(salad);
    expect(trimmed).toContain('Intro sentence');
    expect(trimmed).not.toContain('reliability scalability');
  });

  it('does not flag a normal essay as word salad', () => {
    const essay =
      'Artificial intelligence is changing how people live and work every day. It helps doctors spot disease earlier and lets students learn at their own pace. Used well, it can save time, but people still need to check its answers.';
    expect(isWordSalad(essay)).toBe(false);
    expect(countWords(polishLongFormReply(essay))).toBeLessThanOrEqual(50);
  });

  it('caps long-form replies at 50 words', () => {
    const many = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ');
    expect(countWords(capWords(many, 50))).toBeLessThanOrEqual(50);
    expect(countWords(polishLongFormReply(`${many}.`))).toBeLessThanOrEqual(50);
  });

  it('does not use think fallback for word salad', () => {
    const raw =
      '<think>reliability scalability versatility flexibility robustness transparency fairness accountability accessibility affordability sustainability compatibility interoperability innovation progression</think>Sure';
    expect(visibleChatReply(raw, { allowThinkFallback: true })).toBe('Sure');
  });
});

describe('looksLikeCapabilityRefusal', () => {
  it('catches hallucinated refusals after a tool already answered', () => {
    expect(
      looksLikeCapabilityRefusal(
        'I cannot provide real-time weather information for Mumbai. You can check a weather website or app for the current conditions.',
      ),
    ).toBe(true);
    expect(looksLikeCapabilityRefusal("I don't have access to live stock prices.")).toBe(true);
    expect(looksLikeCapabilityRefusal("I'm unable to provide that information.")).toBe(true);
    expect(looksLikeCapabilityRefusal('I do not have real-time data on that.')).toBe(true);
  });

  it('does not flag real answers', () => {
    expect(looksLikeCapabilityRefusal('It’s 27°C and light rain in Mumbai.')).toBe(false);
    expect(looksLikeCapabilityRefusal('The weather is sunny today.')).toBe(false);
    expect(looksLikeCapabilityRefusal('')).toBe(false);
  });
});
