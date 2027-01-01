'use client';

import { Fragment, useMemo, useState, type ReactNode } from 'react';
import { Badge, type BadgeTone } from '@/components/admin/badge';
import { inputClass, noteClass } from '@/components/admin/config-items';
import { ArrowDown, ArrowUp, ChevronDown, ChevronLeft, ChevronRight, Plus, Search } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import type { AiSettings, CompanyRule } from '@/lib/kumi/assistant/settings';
import { arrange, isFree, limitOf, pageNumbers, rowKeys, statusOf, today, type Ask, type Filter, type SortKey, type Status } from './company-list';
import { countryName } from './countries';

const STATUS: Record<Status, [BadgeTone, string]> = {
  unfinished: ['danger', 'No mailbox yet'],
  no_yes: ['warning', 'Waiting for yes'],
  country: ['warning', 'Country closed'],
  no_provider: ['warning', 'No provider fits'],
  ready: ['success', 'Ready'],
  not_in_plan: ['muted', 'Not in its plan'],
};
const CHIPS: [Filter, string][] = [
  ['', 'All'], ['ready', 'Ready'], ['no_yes', 'Waiting for yes'], ['country', 'Country closed'], ['no_provider', 'No provider fits'],
  ['not_in_plan', 'Not in its plan'], ['unfinished', 'No mailbox yet'], ['own', 'Added here'],
];
const COLUMNS: { key?: SortKey; title: string; up?: string; down?: string; className?: string }[] = [
  { key: 'name', title: 'Company', up: 'Company: A to Z', down: 'Company: Z to A' },
  { key: 'status', title: 'Janet', up: 'Needs a look first', down: 'Needs a look last' },
  { key: 'plan', title: 'Plan', up: 'Free months that end soonest first', down: 'Free months that end soonest last' },
  { key: 'limit', title: 'Daily limit', up: 'Fewest requests first', down: 'Most requests first', className: 'text-right' },
  { title: 'Countries' },
];
const START: Ask = { search: '', filter: '', sort: 'name', down: false };
const SIZES = [25, 50, 100];
const number = (n: number) => n.toLocaleString('en');
const shortDay = (day: string) => new Date(`${day}T12:00:00Z`).toLocaleDateString('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'short', year: 'numeric' });

function Pages({ page, pages, onPage }: { page: number; pages: number; onPage: (page: number) => void }) {
  return (
    <nav aria-label="Pages" className="flex items-center gap-1">
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Previous page" disabled={page === 1} onClick={() => onPage(page - 1)}><ChevronLeft /></Button>
      {pageNumbers(page, pages).map((n, i) => (n === '…'
        ? <span key={`gap ${i}`} aria-hidden="true" className="px-1">…</span>
        : <Button key={n} type="button" variant={n === page ? 'default' : 'ghost'} size="sm" className="min-w-8 px-2" aria-label={`Page ${n}`} aria-current={n === page ? 'page' : undefined} onClick={() => onPage(n)}>{number(n)}</Button>))}
      <Button type="button" variant="ghost" size="icon-sm" aria-label="Next page" disabled={page === pages} onClick={() => onPage(page + 1)}><ChevronRight /></Button>
    </nav>
  );
}

/**
 * All companies, a page at a time. A row opens its fields below it. Rows are
 * put in order only when someone searches, sorts, turns the page, or adds or
 * removes one: a row must not jump away while it is being edited.
 */
export function CompanyTable({ settings, readOnly, onAdd, children }: {
  settings: AiSettings;
  readOnly: boolean;
  onAdd: () => void;
  /** The fields of the company at this place in the list. */
  children: (company: CompanyRule, at: number, beforeRemove: () => void) => ReactNode;
}) {
  const { companies } = settings;
  const keys = rowKeys(companies);
  const [ask, setAsk] = useState(START);
  const [page, setPage] = useState(1);
  const [size, setSize] = useState(SIZES[0]);
  const [open, setOpen] = useState<string[]>([]);
  const [day] = useState(() => today());
  const [arranged, setArranged] = useState({ settings, keys });
  if (arranged.keys.length !== keys.length || arranged.keys.some((key, i) => key !== keys[i])) setArranged({ settings, keys });
  const { order } = useMemo(() => arrange(arranged.settings.companies, arranged.settings, ask, day), [arranged, ask, day]);
  const { counts } = useMemo(() => arrange(settings.companies, settings, ask, day), [settings, ask, day]);

  const show = (part: Partial<Ask>) => {
    setAsk({ ...ask, ...part });
    setPage(1);
    setArranged({ settings, keys });
  };
  const pages = Math.max(1, Math.ceil(order.length / size));
  const now = Math.min(page, pages);
  const rows = order.slice((now - 1) * size, now * size).filter((at) => at < companies.length);
  const turn = (to: number) => { setPage(to); setArranged({ settings, keys }); };
  const toggle = (key: string) => setOpen((was) => (was.includes(key) ? was.filter((k) => k !== key) : [...was, key]));
  /** Before a removal: the other rows keep their place, and the later entries added here move up by one number. */
  const remove = (at: number) => {
    const key = keys[at];
    setArranged((was) => {
      const rest = was.settings.companies.filter((_, i) => i !== at);
      return { settings: { ...was.settings, companies: rest }, keys: rowKeys(rest) };
    });
    const place = (k: string) => Number(/^own (\d+)$/.exec(k)?.[1] ?? -1);
    setOpen((was) => was.filter((k) => k !== key).map((k) => (place(k) > place(key) ? `own ${place(k) - 1}` : k)));
  };
  const add = () => {
    onAdd();
    // Without a name it stands first.
    setAsk(START);
    setPage(1);
    setOpen((was) => [...was, `own ${keys.filter((key) => key.startsWith('own ')).length}`]);
  };
  const range = order.length > 0 ? `${number((now - 1) * size + 1)} to ${number(Math.min(now * size, order.length))} of ${number(order.length)}` : '';

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto text-sm font-medium text-foreground">{companies.length === 0 ? 'No companies yet' : companies.length === 1 ? '1 company' : `${number(companies.length)} companies`}</p>
        <Button type="button" variant="outline" size="sm" className="gap-2" disabled={readOnly} onClick={add}><Plus className="h-4 w-4" />Add a company</Button>
      </div>
      {companies.length > 0 && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-0 flex-1 basis-64">
              <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input type="search" value={ask.search} onChange={(e) => show({ search: e.target.value })} aria-label="Search company or mailbox" placeholder="Search company or mailbox" autoComplete="off" spellCheck={false} maxLength={100} className={cn(inputClass, 'w-full pl-8')} />
            </div>
            <select aria-label="Sort by" value={`${ask.sort} ${ask.down}`} onChange={(e) => { const [sort, down] = e.target.value.split(' '); show({ sort: sort as SortKey, down: down === 'true' }); }} className={cn(inputClass, 'w-full md:hidden')}>
              {COLUMNS.flatMap((c) => (c.key ? [<option key={c.key} value={`${c.key} false`}>{c.up}</option>, <option key={`${c.key} down`} value={`${c.key} true`}>{c.down}</option>] : []))}
            </select>
          </div>
          <div role="group" aria-label="Show" className="flex flex-wrap gap-1.5">
            {CHIPS.filter(([key]) => !key || counts[key] || ask.filter === key).map(([key, title]) => (
              <button key={key} type="button" aria-pressed={ask.filter === key} onClick={() => show({ filter: key })} className={cn('inline-flex min-h-8 items-center gap-1.5 rounded-full border px-3 text-xs font-medium', ask.filter === key ? 'border-primary bg-primary/10 text-foreground' : 'border-border text-foreground hover:bg-muted')}>
                {title}<span className="text-muted-foreground">{number(counts[key] ?? 0)}</span>
              </button>
            ))}
          </div>
          {rows.length === 0 ? (
            <p role="status" className="flex flex-wrap items-center gap-3 text-sm text-muted-foreground">
              Nothing fits what you are looking for.
              <Button type="button" variant="outline" size="sm" onClick={() => show({ search: '', filter: '' })}>Show all</Button>
            </p>
          ) : (
            <table className="w-full text-sm max-md:block">
              <thead className="max-md:hidden">
                <tr className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                  {COLUMNS.map(({ key, title, className }) => (
                    <th key={title} scope="col" aria-sort={key && (key === ask.sort ? (ask.down ? 'descending' : 'ascending') : 'none')} className={cn('px-3 text-left font-semibold whitespace-nowrap', className)}>
                      {key ? (
                        <button type="button" onClick={() => show({ sort: key, down: key === ask.sort && !ask.down })} className={cn('inline-flex min-h-9 items-center gap-1 hover:text-foreground', key === ask.sort && 'text-foreground')}>
                          {title}{key === ask.sort && (ask.down ? <ArrowDown className="h-3.5 w-3.5" /> : <ArrowUp className="h-3.5 w-3.5" />)}
                        </button>
                      ) : title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="max-md:block">
                {rows.map((at) => {
                  const company = companies[at];
                  const key = keys[at];
                  const isOpen = open.includes(key);
                  const [tone, label] = STATUS[statusOf(company, settings)];
                  const none = company.on === false;
                  return (
                    <Fragment key={key}>
                      <tr onClick={() => toggle(key)} className={cn('cursor-pointer border-b border-border hover:bg-primary/5 max-md:grid max-md:grid-cols-[minmax(0,1fr)_auto] max-md:gap-x-3 max-md:gap-y-1 max-md:py-3', isOpen && 'border-b-0 bg-primary/5')}>
                        <td className="min-w-0 px-3 py-2.5 max-md:p-0">
                          <button type="button" aria-expanded={isOpen} onClick={(e) => { e.stopPropagation(); toggle(key); }} className="flex w-full min-w-0 items-start gap-2 text-left">
                            <ChevronDown className={cn('mt-0.5 h-4 w-4 flex-none text-muted-foreground transition-transform', !isOpen && '-rotate-90')} />
                            <span className="min-w-0">
                              <span className="block font-medium text-foreground [overflow-wrap:anywhere]">{company.name || 'New company'}</span>
                              <span className={cn(noteClass, 'block [overflow-wrap:anywhere]')}>{company.mailboxes.slice(0, 2).map((m) => m.replace(/^\*@/, '')).join(', ')}{company.mailboxes.length > 2 && ` and ${number(company.mailboxes.length - 2)} more`}{!company.client && `${company.mailboxes.length ? ' · ' : ''}Added here`}</span>
                            </span>
                          </button>
                        </td>
                        <td className="px-3 py-2.5 max-md:p-0 max-md:text-right"><Badge tone={tone}>{label}</Badge></td>
                        <td className="px-3 py-2.5 max-md:py-0 max-md:pl-6 max-md:pr-0 max-md:text-xs max-md:text-muted-foreground">{none ? <span className="text-muted-foreground max-md:hidden">None</span> : isFree(company, day) ? `Free until ${shortDay(company.freeUntil!)}` : 'Paying'}</td>
                        <td className="px-3 py-2.5 text-right tabular-nums max-md:p-0 max-md:text-xs max-md:text-muted-foreground">{none ? <span className="text-muted-foreground max-md:hidden">None</span> : number(limitOf(company, settings, day))}{!none && <span className="md:hidden"> a day</span>}</td>
                        <td className="px-3 py-2.5 text-muted-foreground max-md:hidden">{company.countries.map(countryName).join(', ') || 'None'}</td>
                      </tr>
                      {isOpen && (
                        <tr className="border-b border-border max-md:block"><td colSpan={COLUMNS.length} className="p-3 max-md:block max-md:px-0">{children(company, at, () => remove(at))}</td></tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          )}
          {order.length > SIZES[0] && (
            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 text-sm text-muted-foreground">
              <span role="status">{range}</span>
              <label className="inline-flex items-center gap-2">Rows on a page
                <select value={size} onChange={(e) => { setSize(Number(e.target.value)); turn(1); }} className={cn(inputClass, 'w-auto')}>{SIZES.map((n) => <option key={n} value={n}>{n}</option>)}</select>
              </label>
              {pages > 1 && <Pages page={now} pages={pages} onPage={turn} />}
            </div>
          )}
        </>
      )}
    </div>
  );
}
