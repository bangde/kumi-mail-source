import { describe, expect, it, vi } from 'vitest';
import type { EmailReadView, EmailSummary } from '@/lib/plugin-types';
import { baseSubject, guessContact, otherRecipients, readThread } from '../src/thread';

const mail = (id: string, receivedAt: string, over: object = {}) => ({
  id, threadId: 't1', accountId: 'a', subject: 'Re: Lunch', receivedAt, text: `text ${id}`, preview: '',
  from: [{ name: 'Ann', email: 'ann@acme.com' }], to: [{ name: '', email: 'me@kumi.test' }], cc: [], ...over,
}) as unknown as EmailReadView;

describe('readThread', () => {
  it('reads the other messages of the same conversation, oldest first', async () => {
    const all = [mail('2', '2026-12-02'), mail('1', '2026-12-01'), mail('9', '2026-12-03', { threadId: 'other' })];
    const search = vi.fn(async () => all as unknown as EmailSummary[]);
    const get = vi.fn(async (id: string) => all.find((m) => m.id === id) ?? null);
    const { thread, truncated } = await readThread({ search, get }, all[0]);
    expect(search).toHaveBeenCalledWith({ subject: 'Lunch', limit: 50 });
    expect(thread.messages.map((m) => m.text)).toEqual(['text 1', 'text 2']);
    expect(thread.messages[0]).toMatchObject({ from: 'Ann <ann@acme.com>', to: 'me@kumi.test' });
    expect(truncated).toBe(false);
  });
  it('falls back to the open message, and says when messages were left out', async () => {
    const open = mail('1', '2026-12-01');
    const get = async () => null;
    expect((await readThread({ search: () => Promise.reject(new Error()), get }, open)).thread.messages).toHaveLength(1);
    expect((await readThread({ search: async () => [mail('2', '2026-12-02')] as unknown as EmailSummary[], get }, open)).truncated).toBe(true);
  });
});

it('baseSubject drops reply and forward marks', () => {
  expect(baseSubject('Re: FW: Aw[2]: Lunch: Friday')).toBe('Lunch: Friday');
  expect(baseSubject('Report: Q4')).toBe('Report: Q4');
});

it('guessContact reads the name, else the address', () => {
  expect(guessContact({ name: 'Ann Mary Lee', email: 'x@y.co' })).toEqual({ firstName: 'Ann', lastName: 'Mary Lee' });
  expect(guessContact({ name: '', email: 'ann.lee@y.co' })).toEqual({ firstName: 'Ann', lastName: 'Lee' });
});

it('otherRecipients counts who Reply all adds besides the sender and me', () => {
  const email = { from: [{ email: 'Ann@acme.com' }], to: [{ email: 'me@kumi.test' }, { email: 'bob@acme.com' }], cc: [{ email: 'ann@acme.com' }, { email: 'Bob@acme.com' }, { email: 'cy@acme.com' }] };
  expect(otherRecipients(email as never, 'ME@kumi.test')).toBe(2);
  expect(otherRecipients({ from: [{ email: 'a@b.co' }], to: [{ email: 'me@kumi.test' }], cc: [] } as never, 'me@kumi.test')).toBe(0);
});
