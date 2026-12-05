import { describe, expect, it } from 'vitest';

import { blockToToolStep } from '@/lib/capabilities/adapters';
import { analyzeDraftIntent, fallbackDraft } from '@/lib/capabilities/nl-drafts';
import { parseCapabilityDraft } from '@/lib/capabilities/nl-parse';

describe('analyzeDraftIntent', () => {
  it('detects compose-and-open patterns', () => {
    const gmail = analyzeDraftIntent('open gmail and draft a mail');
    expect(gmail.needsOpenLink).toBe(true);
    expect(gmail.needsCompose).toBe(true);
    expect(gmail.multiStep).toBe(true);
  });
});

describe('fallbackDraft', () => {
  it('composes llm flow for gmail draft requests', () => {
    const d = fallbackDraft('open gmail and draft a mail');
    expect(d.kind).toBe('flow');
    expect(d.blocks.some((b) => b.kind === 'llm')).toBe(true);
    expect(d.blocks.some((b) => b.kind === 'open_url')).toBe(true);
  });

  it('composes resolve-then-open for video play requests', () => {
    const d = fallbackDraft('opens youtube and plays whatever video i ask for');
    expect(d.kind).toBe('flow');
    expect(d.blocks.map((b) => b.kind)).toEqual(['web_search', 'llm', 'open_url']);
  });

  it('defaults to web search for simple lookup prompts', () => {
    const d = fallbackDraft('summarize tech news');
    expect(d.blocks[0]?.kind).toBe('web_search');
  });
});

describe('parseCapabilityDraft', () => {
  it('accepts llm-authored multi-step JSON', () => {
    const raw = JSON.stringify({
      name: 'send_chat_message',
      description: 'Open a chat app and send a message to someone',
      kind: 'flow',
      variables: [
        { name: 'contact', description: 'Who to message' },
        { name: 'message', description: 'What to send' },
      ],
      blocks: [
        { id: 'b1', kind: 'llm', config: { instructions: 'Build wa.me link for ${contact}: ${message}', resultVar: 'link' } },
        { id: 'b2', kind: 'open_url', config: { url: '${link}' } },
      ],
      examples: [{ prompt: 'message mom hello on whatsapp', call: '{}' }],
    });
    const d = parseCapabilityDraft(raw, 'message mom hello on whatsapp');
    expect(d?.kind).toBe('flow');
    expect(d?.blocks.map((b) => b.kind)).toEqual(['llm', 'open_url']);
    expect(d?.variables).toHaveLength(2);
  });

  it('rejects unknown block kinds', () => {
    const raw = JSON.stringify({
      name: 'bad',
      description: 'bad',
      blocks: [{ id: 'b1', kind: 'not_a_real_block', config: {} }],
    });
    expect(parseCapabilityDraft(raw, 'test')).toBeNull();
  });
});

describe('blockToToolStep', () => {
  it('converts ${var} to {{input.var}} for recipe runner', () => {
    const step = blockToToolStep({
      id: 'b1',
      kind: 'open_url',
      config: { url: 'https://example.com?q=${video}' },
    });
    expect(step.args.url).toBe('https://example.com?q={{input.video}}');
  });
});
