import { describe, expect, it, vi } from 'vitest';

vi.mock('@/lib/tools/fill', () => ({
  fillToolArgs: vi.fn(),
  missingFields: vi.fn(),
  paramPickWidgets: vi.fn(),
}));

import { pendingFromWidget, pendingFromWidgets } from '@/lib/schedule/pending';
import { isInteractiveWidget } from '@/lib/widgets/interactive';

describe('pendingFromWidget', () => {
  it('captures message drafts generically', () => {
    const pending = pendingFromWidget({
      kind: 'messageDraft',
      id: 'm1',
      data: { channel: 'email', to: [], subject: 'Hi', body: 'Hello' },
    });
    expect(pending?.kind).toBe('widget');
    expect(pending?.widget?.kind).toBe('messageDraft');
    expect(pending?.fields.map((f) => f.name)).toEqual(['to', 'subject', 'body']);
    expect(pending?.partialArgs.subject).toBe('Hi');
  });

  it('captures option lists for tools', () => {
    const pending = pendingFromWidget({
      kind: 'optionList',
      id: 'o1',
      data: { title: 'Pick todo', param: 'todoid', toolId: 't1', options: [{ id: '1', label: 'A', value: '1' }] },
    });
    expect(pending?.kind).toBe('widget');
    expect(pending?.toolId).toBe('t1');
  });

  it('ignores display-only widgets', () => {
    expect(pendingFromWidget({ kind: 'stats', id: 's1', data: { label: 'Count', value: '1' } })).toBeUndefined();
  });
});

describe('pendingFromWidgets', () => {
  it('returns first interactive widget', () => {
    const pending = pendingFromWidgets([
      { kind: 'stats', id: 's1', data: { label: 'x', value: '1' } },
      {
        kind: 'messageDraft',
        id: 'm1',
        data: { channel: 'email', to: [], subject: 'Hi', body: 'Body' },
      },
    ]);
    expect(pending?.widget?.kind).toBe('messageDraft');
  });
});

describe('isInteractiveWidget', () => {
  it('knows interactive kinds', () => {
    expect(isInteractiveWidget({ kind: 'plan', id: 'p', data: { title: 'Plan', todos: [] } })).toBe(true);
    expect(isInteractiveWidget({ kind: 'codeBlock', id: 'c', data: { code: 'x' } })).toBe(false);
  });
});
