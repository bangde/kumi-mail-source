import { adminStateDocs } from '@/lib/admin/admin-store';
import { logger } from '@/lib/logger';
import { PROVIDER_IDS, listPrice, type ProviderId } from './catalog';
import type { AiUsage } from './provider';

/**
 * What each provider was used for, by day (UTC): kumi-ai-usage.json in the
 * admin state. Numbers only, no users and no content. On disk, so a restart
 * doesn't give a provider its daily limit back.
 */

const FILE = 'kumi-ai-usage.json';
const KEEP_DAYS = 31;

export interface DayUse {
  requests: number;
  inputTokens: number;
  outputTokens: number;
  /** List price in US dollars, of the requests whose price is known. */
  cost: number;
}
type Days = Record<string, Partial<Record<ProviderId, DayUse>>>;

const today = (now = new Date()) => now.toISOString().slice(0, 10);
const NONE: DayUse = { requests: 0, inputTokens: 0, outputTokens: 0, cost: 0 };

function parse(data: Buffer | null | undefined): Days {
  try {
    const days = data ? JSON.parse(data.toString('utf-8')) as Days : {};
    return days && typeof days === 'object' ? days : {};
  } catch {
    return {};
  }
}

async function update(day: string, id: ProviderId, fn: (use: DayUse) => DayUse | null): Promise<boolean> {
  let done = false;
  await adminStateDocs().update(FILE, (current) => {
    const days = parse(current);
    const next = fn({ ...NONE, ...days[day]?.[id] });
    done = next !== null;
    if (!next) return undefined;
    const kept = Object.fromEntries(Object.entries(days).sort(([a], [b]) => (a < b ? 1 : -1)).slice(0, KEEP_DAYS));
    return JSON.stringify({ ...kept, [day]: { ...days[day], [id]: next } });
  });
  return done;
}

/** Counts a request before it is made; null when the provider's daily limit is reached. */
export async function reserve(id: ProviderId, limit: number): Promise<string | null> {
  const day = today();
  const ok = await update(day, id, (use) => (limit > 0 && use.requests >= limit ? null : { ...use, requests: use.requests + 1 }));
  return ok ? day : null;
}

/** Adds what a counted request used. Never fails the answer it belongs to. */
export async function record(day: string, id: ProviderId, model: string, used: AiUsage): Promise<void> {
  try {
    await update(day, id, (use) => ({
      requests: use.requests,
      inputTokens: use.inputTokens + used.inputTokens,
      outputTokens: use.outputTokens + used.outputTokens,
      cost: use.cost + (listPrice(id, model, used.inputTokens, used.outputTokens) ?? 0),
    }));
  } catch (error) {
    logger.warn('kumi-assistant: usage not recorded', { provider: id, error: error instanceof Error ? error.message : 'unknown' });
  }
}

export interface UsageSummary {
  today: DayUse;
  last30: DayUse;
}

export async function readUsage(): Promise<Record<ProviderId, UsageSummary>> {
  const days = parse((await adminStateDocs().get(FILE))?.data);
  const from = today(new Date(Date.now() - 29 * 24 * 60 * 60 * 1000));
  const recent = Object.entries(days).filter(([day]) => day >= from).map(([, uses]) => uses);
  return Object.fromEntries(PROVIDER_IDS.map((id) => {
    const last30 = recent.reduce<DayUse>((sum, uses) => {
      const use = { ...NONE, ...uses[id] };
      return {
        requests: sum.requests + use.requests,
        inputTokens: sum.inputTokens + use.inputTokens,
        outputTokens: sum.outputTokens + use.outputTokens,
        cost: sum.cost + use.cost,
      };
    }, NONE);
    return [id, { today: { ...NONE, ...days[today()]?.[id] }, last30 }];
  })) as Record<ProviderId, UsageSummary>;
}
