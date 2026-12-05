import { beforeAll, describe, expect, it, vi } from 'vitest';

import { matchExamplePrompt, capabilityIndexText, scoreFlowLike } from '@/lib/capabilities/score';
import { hackerNewsExampleFlow } from '@/lib/flows/schema';
import { scoreFlow } from '@/lib/flows/match';

vi.mock('@/lib/flows/store', () => ({
  listFlows: vi.fn(async () => [hackerNewsExampleFlow()]),
}));
vi.mock('@/lib/flows/embed', () => ({
  retrieveSimilarFlows: vi.fn(async () => []),
}));
vi.mock('@/lib/tools/store', () => ({
  listTools: vi.fn(async () => []),
}));
vi.mock('@/lib/tools/select', () => ({
  scoreTool: vi.fn(() => 0),
}));
vi.mock('@/lib/log', () => ({ logChat: vi.fn() }));

describe('capabilityIndexText', () => {
  it('includes example prompts', () => {
    const flow = hackerNewsExampleFlow();
    const text = capabilityIndexText({
      name: flow.name,
      description: flow.description,
      variables: flow.variables,
      examples: flow.examples,
    });
    expect(text).toContain('Find AI posts on Hacker News');
  });
});

describe('matchExamplePrompt', () => {
  it('matches exact example prompt', () => {
    const hit = matchExamplePrompt(hackerNewsExampleFlow().examples, 'Find AI posts on Hacker News');
    expect(hit?.score).toBeGreaterThanOrEqual(8);
  });
});

describe('scoreFlow', () => {
  it('scores hacker news query', () => {
    const s = scoreFlow(hackerNewsExampleFlow(), 'Find AI posts on Hacker News front page');
    expect(s).toBeGreaterThanOrEqual(2);
  });
});

describe('routeFlow', () => {
  let routeFlow: (text: string) => Promise<{ flow: { name: string }; confidence: string; exampleHit: boolean } | null>;
  let fillFlowArgs: (flow: typeof hackerNewsExampleFlow extends () => infer R ? R : never, query: string) => Record<string, unknown>;

  beforeAll(async () => {
    const router = await import('@/lib/capabilities/router');
    routeFlow = router.routeFlow;
    fillFlowArgs = router.fillFlowArgs;
  });

  it('high confidence on example prompt', async () => {
    const route = await routeFlow('Find AI posts on Hacker News');
    expect(route?.flow.name).toBe('hacker_news_filter');
    expect(route?.confidence).toBe('high');
    expect(route?.exampleHit).toBe(true);
  });

  it('fills topic variable from query', () => {
    const args = fillFlowArgs(hackerNewsExampleFlow(), 'Find AI posts on Hacker News');
    expect(String(args.topicOfInterest ?? '')).toMatch(/ai/i);
    expect(args.input).toBe('Find AI posts on Hacker News');
  });

  it('fills email-style variables with defaults', () => {
    const flow = {
      ...hackerNewsExampleFlow(),
      variables: [
        { name: 'topic', description: 'Topic', defaultValue: 'Follow up' },
        { name: 'recipient', description: 'Recipient', defaultValue: 'Team' },
        { name: 'tone', description: 'Tone', defaultValue: 'professional' },
      ],
    };
    const args = fillFlowArgs(flow, 'This jobs drafts email');
    expect(args.input).toBe('This jobs drafts email');
    expect(args.topic).toMatch(/this jobs drafts email/i);
    expect(args.recipient).toBe('Team');
    expect(args.tone).toBe('professional');
  });
});

describe('scoreFlowLike', () => {
  it('boosts when name tokens match', () => {
    const flow = hackerNewsExampleFlow();
    const s = scoreFlowLike(flow.name, flow.description, flow.variables, flow.examples, 'hacker news filter');
    expect(s).toBeGreaterThanOrEqual(4);
  });
});
