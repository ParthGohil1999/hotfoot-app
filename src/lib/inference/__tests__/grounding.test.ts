import { describe, expect, it } from 'vitest';

import {
  applyGrounding,
  buildGroundingContext,
  extractClaims,
  verifyReplyGrounded,
} from '@/lib/inference/grounding';
import { detectSocialKind } from '@/lib/inference/templates';
import { looksLikeMemoryAsk } from '@/lib/intent/detect';

import golden from './fixtures/golden-prompts.json';

describe('grounding', () => {
  it('extracts temporal and familiarity claims', () => {
    const claims = extractClaims('Hi Again! How do your plans look tomorrow?');
    expect(claims.some((c) => c.kind === 'temporal')).toBe(true);
    expect(claims.some((c) => c.kind === 'familiarity')).toBe(true);
  });

  it('rejects ungrounded tiny ramble on greeting', () => {
    const ctx = buildGroundingContext({
      userText: 'Hiii',
      slug: 'qwen3-0-6b-q',
      tiny: true,
    });
    const result = verifyReplyGrounded(
      'Hi Again! How do your plans look tomorrow morning dear friend?',
      ctx,
    );
    expect(result.ok).toBe(false);
  });

  it('accepts tool-grounded temperature', () => {
    const ctx = buildGroundingContext({
      userText: 'weather in Boston',
      toolFact: 'Boston: 72°F, clear',
      slug: 'lfm2-5-350m-q',
      tiny: false,
    });
    const result = verifyReplyGrounded('It is 72°F in Boston.', ctx);
    expect(result.ok).toBe(true);
  });

  it('rejects invented numbers vs tool fact', () => {
    const ctx = buildGroundingContext({
      userText: 'weather in Boston',
      toolFact: 'Boston: 72°F, clear',
      slug: 'lfm2-5-350m-q',
      tiny: false,
    });
    const result = verifyReplyGrounded('It is 99°F in Boston.', ctx);
    expect(result.ok).toBe(false);
    expect(result.fallbackKind).toBe('tool_fact');
  });

  it('rejects capability refusal when a tool fact exists', () => {
    const ctx = buildGroundingContext({
      userText: 'what is the weather in mumbai',
      toolFact: 'It’s 27°C and light rain in Mumbai.',
      slug: 'qwen3-1-7b-q',
      tiny: false,
    });
    const refusal =
      'I cannot provide real-time weather information for Mumbai. You can check a weather website or app for the current conditions.';
    const result = verifyReplyGrounded(refusal, ctx);
    expect(result.ok).toBe(false);
    expect(result.fallbackKind).toBe('tool_fact');
    const out = applyGrounding(refusal, ctx);
    expect(out.text).toBe('It’s 27°C and light rain in Mumbai.');
  });

  it('applyGrounding falls back to greeting template on tiny fail', () => {
    const ctx = buildGroundingContext({
      userText: 'Hiii',
      slug: 'qwen3-0-6b-q',
      tiny: true,
    });
    const out = applyGrounding('Hi Again! Your plans tomorrow look great dear friend.', ctx);
    expect(out.ok).toBe(false);
    expect(out.text).toMatch(/help you today|What can I do/i);
  });

  it('memory overlap accepts grounded summary', () => {
    const ctx = buildGroundingContext({
      userText: 'what did I say about shipping',
      slug: 'lfm2-5-350m-q',
      tiny: false,
      memoryTurn: true,
      ragChunks: [{ content: 'I want to ship the feature by Friday if we can.', score: 0.42 }],
    });
    const result = verifyReplyGrounded(
      'You mentioned wanting to ship the feature by Friday.',
      ctx,
    );
    expect(result.ok).toBe(true);
  });

  it('requires evidence overlap on factual turns', () => {
    const ctx = buildGroundingContext({
      userText: 'what is vertiover 16',
      slug: 'qwen3-1-7b-q',
      tiny: false,
      factualTurn: true,
      evidenceTexts: ['Vertiover 16 is documented as a software version label.'],
    });
    const bad = verifyReplyGrounded('VertIOVER adalah versi terbaru dari software.', ctx);
    expect(bad.ok).toBe(false);
    const ok = verifyReplyGrounded(
      'Vertiover 16 is documented as a software version label in the sources.',
      ctx,
    );
    expect(ok.ok).toBe(true);
  });
});

describe('golden-prompts', () => {
  for (const row of golden) {
    it(row.id, () => {
      if ('expectSocial' in row && row.expectSocial) {
        expect(detectSocialKind(row.input)).toBe(row.expectSocial);
        return;
      }
      if ('expectMemory' in row && row.expectMemory) {
        expect(looksLikeMemoryAsk(row.input)).toBe(true);
        return;
      }
      if ('reply' in row && row.reply) {
        const ctx = buildGroundingContext({
          userText: row.userText ?? '',
          toolFact: 'toolFact' in row ? row.toolFact : undefined,
          ragChunks: 'ragChunks' in row ? row.ragChunks : undefined,
          factualTurn: 'factualTurn' in row ? Boolean(row.factualTurn) : undefined,
          evidenceTexts: 'evidenceTexts' in row ? row.evidenceTexts : undefined,
          slug: row.tiny ? 'qwen3-0-6b-q' : 'lfm2-5-350m-q',
          tiny: Boolean(row.tiny),
          memoryTurn: Boolean(row.memoryTurn),
          skipVerify: Boolean(row.skipVerify),
        });
        const result = verifyReplyGrounded(row.reply, ctx);
        expect(result.ok).toBe(Boolean(row.expectGrounded));
        if ('expectFallback' in row && row.expectFallback) {
          expect(result.fallbackKind).toBe(row.expectFallback);
        }
      }
    });
  }
});
