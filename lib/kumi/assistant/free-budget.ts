import { adminStateDocs } from '@/lib/admin/admin-store';
import { PROVIDERS, listPrice, priceOf, type ProviderId } from './catalog';
import type { AiUsage, AssistantThread } from './provider';

/**
 * What the clients in their free months cost together, by month (UTC):
 * kumi-ai-free.json in the admin state, in US dollars at list price. A request
 * holds its likely price before it is made and pays the real one after it, so
 * many at once can't run past the cap. One whose price never came back (cut
 * off, cancelled) keeps the likely one, because it may have been billed.
 */

const FILE = 'kumi-ai-free.json';
const KEEP_MONTHS = 13;
/** A long answer with its thinking. */
const LIKELY_OUTPUT_TOKENS = 2_000;

type Months = Record<string, number>;
export const thisMonth = (now = new Date()) => now.toISOString().slice(0, 7);

function parse(data: Buffer | null | undefined): Months {
  if (!data) return {};
  // Damaged is an error: an empty file would give the whole budget back.
  const months = JSON.parse(data.toString('utf-8')) as unknown;
  if (!months || typeof months !== 'object' || Array.isArray(months)) throw new Error('kumi-ai-free.json is damaged');
  return months as Months;
}

/** The list price, and for a model without one the dearest of its provider: never too low. */
export function priceFor(id: ProviderId, model: string, { inputTokens, outputTokens }: AiUsage): number {
  return listPrice(id, model, inputTokens, outputTokens)
    ?? Math.max(0, ...PROVIDERS[id].models.map((m) => { const p = priceOf(m); return (inputTokens * p.input + outputTokens * p.output) / 1_000_000; }));
}

/** Thai and Chinese need about a token for each character, English a quarter of that; counted as one for two. */
export function likelyUsage(thread: AssistantThread): AiUsage {
  const characters = thread.messages.reduce((sum, m) => sum + m.text.length + m.from.length + m.to.length + 60, thread.subject.length);
  return { inputTokens: 1_000 + Math.ceil(characters / 2), outputTokens: LIKELY_OUTPUT_TOKENS };
}

async function add(month: string, amount: number, cap = Infinity): Promise<boolean> {
  let ok = false;
  await adminStateDocs().update(FILE, (current) => {
    const months = parse(current);
    const next = Math.max(0, (Object.hasOwn(months, month) ? months[month] : 0) + amount);
    ok = amount <= 0 || next <= cap;
    if (!ok) return undefined;
    const kept = Object.entries(months).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, KEEP_MONTHS);
    return JSON.stringify({ ...Object.fromEntries(kept), [month]: next });
  });
  return ok;
}

export interface Hold { month: string; amount: number }

/** Sets the likely price aside; null when that would pass the cap. */
export async function hold(cap: number, amount: number): Promise<Hold | null> {
  const month = thisMonth();
  return await add(month, amount, cap) ? { month, amount } : null;
}

/** Puts the real price in place of the one set aside. */
export const settle = async ({ month, amount }: Hold, real: number): Promise<void> => { await add(month, real - amount); };

export async function freeSpent(): Promise<number> {
  const months = parse((await adminStateDocs().get(FILE))?.data);
  return Object.hasOwn(months, thisMonth()) ? months[thisMonth()] : 0;
}
