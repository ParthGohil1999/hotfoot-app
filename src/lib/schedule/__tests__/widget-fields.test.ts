import { describe, expect, it } from 'vitest';

import {
  applyFieldValuesToWidget,
  fieldsFromWidget,
  widgetActionFromFieldValues,
} from '@/lib/schedule/widget-fields';

describe('fieldsFromWidget', () => {
  it('extracts message draft fields', () => {
    const { fields, partialArgs } = fieldsFromWidget({
      kind: 'messageDraft',
      id: 'm1',
      data: { channel: 'email', to: ['a@b.com'], subject: 'Hi', body: 'Hello' },
    });
    expect(fields).toHaveLength(3);
    expect(partialArgs.to).toBe('a@b.com');
  });
});

describe('applyFieldValuesToWidget', () => {
  it('merges edited values into message draft', () => {
    const widget = applyFieldValuesToWidget(
      {
        kind: 'messageDraft',
        id: 'm1',
        data: { channel: 'email', to: [], subject: 'Hi', body: 'Hello' },
      },
      { to: 'me@example.com', subject: 'Updated', body: 'New body' },
    );
    expect(widget.kind).toBe('messageDraft');
    if (widget.kind === 'messageDraft') {
      expect(widget.data.to).toEqual(['me@example.com']);
      expect(widget.data.subject).toBe('Updated');
    }
  });
});

describe('widgetActionFromFieldValues', () => {
  it('builds send action for message drafts', () => {
    const action = widgetActionFromFieldValues(
      {
        kind: 'messageDraft',
        id: 'm1',
        data: { channel: 'email', to: [], subject: 'Hi', body: 'Hello' },
      },
      { subject: 'Hi', body: 'Hello' },
    );
    expect(action).toEqual({ kind: 'messageDraft', id: 'm1', action: 'send' });
  });
});
