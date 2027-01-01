import type { AiSettings, CompanyRule } from '@/lib/kumi/assistant/settings';

/** Searching, sorting and paging of the companies on the AI providers page, in the browser: the page has them all. */

export type Status = 'unfinished' | 'no_yes' | 'country' | 'no_provider' | 'not_in_plan' | 'ready';
export type Filter = '' | Status | 'own';
export type SortKey = 'name' | 'status' | 'plan' | 'limit';
export interface Ask { search: string; filter: Filter; sort: SortKey; down: boolean }

const RANK: Status[] = ['unfinished', 'no_yes', 'country', 'no_provider', 'ready', 'not_in_plan'];

/** What keeps Janet from a company, or 'ready'. The switches for everybody are not looked at. */
export function statusOf(company: CompanyRule, settings: AiSettings): Status {
  if (company.mailboxes.length === 0) return 'unfinished';
  if (company.on === false) return 'not_in_plan';
  if (company.client) {
    if (company.countries.length === 0 || company.countries.some((code) => settings.closedCountries.includes(code))) return 'country';
    if (!company.agreed) return 'no_yes';
  }
  const fits = company.allowed.some((id) => {
    const { countries } = settings.providers[id];
    return countries.includes('*') || company.countries.every((code) => countries.includes(code));
  });
  return fits ? 'ready' : 'no_provider';
}

/** Today in Bangkok, where the clients' plans are counted. */
export const today = (now = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(now);
export const isFree = (company: CompanyRule, day: string) => Boolean(company.freeUntil && day <= company.freeUntil);
export const limitOf = (company: CompanyRule, settings: AiSettings, day: string) => company.dailyLimit ?? (isFree(company, day) ? settings.limits.free : settings.limits.paid);

/** A name for each row that stays the same while it is edited: a client's own id, or the place among the entries added here. */
export function rowKeys(companies: CompanyRule[]): string[] {
  let own = 0;
  return companies.map((c) => (c.client ? `client ${c.client}` : `own ${own++}`));
}

const names = new Intl.Collator('en', { sensitivity: 'base', numeric: true });

/** The places in `companies` of the rows to show, in order, and how many each filter would show. */
export function arrange(companies: CompanyRule[], settings: AiSettings, { search, filter, sort, down }: Ask, day: string) {
  const words = search.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const counts: Record<string, number> = { '': 0, own: 0 };
  const found: { at: number; name: string; status: number; plan: string; limit: number }[] = [];
  companies.forEach((company, at) => {
    const text = `${company.name} ${company.mailboxes.join(' ')}`.toLowerCase();
    if (!words.every((word) => text.includes(word))) return;
    const status = statusOf(company, settings);
    counts[''] += 1;
    counts[status] = (counts[status] ?? 0) + 1;
    if (!company.client) counts.own += 1;
    if (filter && filter !== status && !(filter === 'own' && !company.client)) return;
    // Free months that end first come first, then the paying ones, then those without Janet in their plan.
    const plan = company.on === false ? '~' : isFree(company, day) ? company.freeUntil! : 'paying';
    found.push({ at, name: company.name, status: RANK.indexOf(status), plan, limit: limitOf(company, settings, day) });
  });
  const by = (a: (typeof found)[number], b: (typeof found)[number]) => {
    if (sort === 'name') return 0;
    return sort === 'plan' ? (a.plan < b.plan ? -1 : a.plan > b.plan ? 1 : 0) : a[sort] - b[sort];
  };
  found.sort((a, b) => (by(a, b) || (sort === 'name' ? names.compare(a.name, b.name) : 0)) * (down ? -1 : 1) || names.compare(a.name, b.name) || a.at - b.at);
  return { order: found.map(({ at }) => at), counts };
}

/** 1 … 4 5 6 … 50. */
export function pageNumbers(page: number, pages: number): (number | '…')[] {
  const near = [...new Set([1, page - 1, page, page + 1, pages].filter((n) => n >= 1 && n <= pages))].sort((a, b) => a - b);
  return near.flatMap((n, i) => {
    const gap = i ? n - near[i - 1] : 1;
    return gap === 2 ? [n - 1, n] : gap > 2 ? ['…' as const, n] : [n];
  });
}
