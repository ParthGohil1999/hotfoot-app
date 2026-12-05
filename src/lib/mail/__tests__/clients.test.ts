import { describe, expect, it } from 'vitest';

import { MAIL_CLIENTS, mailClientById } from '@/lib/mail/clients';

describe('mail clients', () => {
  it('builds gmail compose urls', () => {
    const gmail = mailClientById('gmail')!;
    const url = gmail.composeUrl({
      to: ['a@example.com'],
      subject: 'Hello',
      body: 'Body text',
    });
    expect(url).toContain('googlegmail:///co');
    expect(url).toContain('subject=Hello');
    expect(url).toContain('body=Body');
  });

  it('builds outlook compose urls', () => {
    const outlook = mailClientById('outlook')!;
    const url = outlook.composeUrl({ to: [], subject: 'Hi', body: 'Test' });
    expect(url.startsWith('ms-outlook://compose')).toBe(true);
  });

  it('includes a default mailto client', () => {
    expect(MAIL_CLIENTS.some((c) => c.id === 'default')).toBe(true);
  });
});
