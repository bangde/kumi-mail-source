import type { EmailReadView, EmailSummary } from '@/lib/plugin-types';

/** Most messages of one conversation that are read for the AI. The panel says so when there are more. */
export const MAX_THREAD_MESSAGES = 20;

export interface ThreadPayload {
  subject: string;
  messages: { from: string; to: string; date: string; text: string }[];
}

interface MailApi {
  get(id: string, accountId?: string): Promise<EmailReadView | null>;
  search(query: { subject?: string; limit?: number }): Promise<EmailSummary[]>;
}

/** "Re: Fwd: Lunch" → "Lunch", so a search finds every message of the conversation. */
export function baseSubject(subject: string): string {
  let rest = subject.trim();
  for (;;) {
    const next = rest.replace(/^(re|fw|fwd|aw|wg|sv|vs|tr|rv|ตอบกลับ|ส่งต่อ|回复|回覆|转发|轉寄)\s*(\[\d+\])?\s*[:：]\s*/i, '');
    if (next === rest) return rest;
    rest = next;
  }
}

const address = (people: { name: string; email: string }[]) =>
  people.map((p) => (p.name ? `${p.name} <${p.email}>` : p.email)).join(', ');

/**
 * The open message's conversation, oldest first. There is no "get thread" in
 * the plugin API, so it is found by subject and kept to the same threadId; the
 * open message alone is used when that search fails.
 */
export async function readThread(mail: MailApi, open: EmailReadView): Promise<{ thread: ThreadPayload; truncated: boolean }> {
  const subject = baseSubject(open.subject);
  const found = subject ? await mail.search({ subject: subject.slice(0, 500), limit: 50 }).catch(() => []) : [];
  const others = found
    .filter((m) => m.threadId === open.threadId && m.id !== open.id && (!open.accountId || !m.accountId || m.accountId === open.accountId))
    .sort((a, b) => b.receivedAt.localeCompare(a.receivedAt));
  const read = await Promise.all(others.slice(0, MAX_THREAD_MESSAGES - 1).map((m) => mail.get(m.id, m.accountId).catch(() => null)));
  const messages = [open, ...read.filter((m): m is EmailReadView => m !== null)]
    .sort((a, b) => a.receivedAt.localeCompare(b.receivedAt))
    .map((m) => ({ from: address(m.from), to: address([...m.to, ...m.cc]), date: m.receivedAt, text: m.text || m.preview }));
  return { thread: { subject: open.subject, messages }, truncated: messages.length < others.length + 1 };
}

/** First guesses for the "Add to Twenty" form, all editable. */
export function guessContact(from: { name: string; email: string }): { firstName: string; lastName: string } {
  const local = from.email.split('@')[0] ?? '';
  const words = (from.name && !from.name.includes('@') ? from.name : local.replace(/[._-]+/g, ' ')).trim().split(/\s+/).filter(Boolean);
  if (!from.name) words.forEach((w, i) => { words[i] = w.charAt(0).toUpperCase() + w.slice(1); });
  return { firstName: words[0] ?? '', lastName: words.slice(1).join(' ') };
}

/** People on the message other than its sender and the user: who "Reply all" adds. */
export function otherRecipients(email: Pick<EmailReadView, 'from' | 'to' | 'cc'>, selfEmail: string): number {
  const skip = new Set([selfEmail, ...(email.from ?? []).map((a) => a.email)].map((a) => a.toLowerCase()).filter(Boolean));
  const rest = new Set([...(email.to ?? []), ...(email.cc ?? [])].map((a) => a.email.toLowerCase()).filter((a) => a && !skip.has(a)));
  return rest.size;
}
