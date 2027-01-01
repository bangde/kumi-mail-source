import { useState } from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { defaultSettings, parseSettings, type AiSettings, type CompanyRule } from '@/lib/kumi/assistant/settings';
import { Companies } from '../companies';
import { arrange, pageNumbers, statusOf } from '../company-list';

const DAY = '2027-01-10';
const ask = { search: '', filter: '', sort: 'name', down: false } as const;
const client = (n: number, more: Partial<CompanyRule> = {}): CompanyRule => ({
  client: `m${n}`, name: `Client ${n}`, mailboxes: [`*@client${n}.example`], countries: ['TH'], allowed: ['gemini-cloud'], on: true, agreed: { by: 'Ann', on: '2026-12-30' }, ...more,
});
const own = (name: string, mailboxes = [`*@${name.toLowerCase()}.example`]): CompanyRule => ({ name, mailboxes, countries: ['TH'], allowed: ['claude'] });
const many = (n: number) => Array.from({ length: n }, (_, i) => client(i + 1));

let latest: AiSettings;
function Page({ companies }: { companies: CompanyRule[] }) {
  const [settings, setSettings] = useState<AiSettings>({ ...defaultSettings(), companies });
  latest = settings;
  return <Companies settings={settings} onChange={(part) => setSettings((now) => ({ ...now, ...part }))} onYes={async () => {}} readOnly={false} />;
}
const names = () => screen.getAllByRole('row').slice(1).map((row) => within(row).queryAllByRole('button')[0]?.querySelector('.font-medium')?.textContent).filter(Boolean);

describe('the table of companies', () => {
  it('shows a page at a time, and finds one among thousands', () => {
    render(<Page companies={many(3000)} />);
    expect(names()).toHaveLength(25);
    expect(names()[1]).toBe('Client 2');
    expect(screen.getByText('1 to 25 of 3,000')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Page 120' }));
    expect(names().at(-1)).toBe('Client 3000');
    fireEvent.change(screen.getByLabelText('Search company or mailbox'), { target: { value: 'client2718.ex' } });
    expect(names()).toEqual(['Client 2718']);
    fireEvent.change(screen.getByLabelText('Search company or mailbox'), { target: { value: 'nobody' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show all' }));
    expect(names()).toHaveLength(25);
  });
  it('sorts by a column, and back', () => {
    render(<Page companies={[client(1, { dailyLimit: 50 }), client(2, { dailyLimit: 5 }), client(3)]} />);
    fireEvent.click(screen.getByRole('button', { name: 'Daily limit' }));
    expect(names()).toEqual(['Client 2', 'Client 3', 'Client 1']);
    fireEvent.click(screen.getByRole('button', { name: 'Daily limit' }));
    expect(names()).toEqual(['Client 1', 'Client 3', 'Client 2']);
    expect(screen.getByRole('columnheader', { name: 'Daily limit' })).toHaveAttribute('aria-sort', 'descending');
  });
  it('filters by what is missing', () => {
    render(<Page companies={[client(1), client(2, { agreed: undefined }), client(3, { countries: ['HK'] }), client(4, { on: false }), own('Office')]} />);
    const chips = within(screen.getByRole('group', { name: 'Show' }));
    expect(chips.getAllByRole('button').map((b) => b.textContent)).toEqual(['All5', 'Ready2', 'Waiting for yes1', 'Country closed1', 'Not in its plan1', 'Added here1']);
    fireEvent.click(chips.getByRole('button', { name: /Waiting for yes/ }));
    expect(names()).toEqual(['Client 2']);
  });
  it('changes the right company, and the row stays while its name is typed', () => {
    render(<Page companies={[...many(2), own('Bravo'), own('Alpha')]} />);
    fireEvent.click(screen.getByRole('button', { name: /^Bravo/ }));
    const before = names();
    fireEvent.change(screen.getByLabelText('Company name'), { target: { value: 'Zulu' } });
    expect(names()).toEqual(before.map((n) => (n === 'Bravo' ? 'Zulu' : n)));
    expect(latest.companies.map((c) => c.name)).toEqual(['Client 1', 'Client 2', 'Zulu', 'Alpha']);
  });
  it('adds a company at the top, open, whatever was searched for, and removes the right one', () => {
    render(<Page companies={[own('Bravo'), ...many(40)]} />);
    fireEvent.change(screen.getByLabelText('Search company or mailbox'), { target: { value: 'client 7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add a company' }));
    expect(names()[0]).toBe('New company');
    fireEvent.change(screen.getByLabelText('Company name'), { target: { value: 'Newest' } });
    expect(latest.companies.at(-1)!.name).toBe('Newest');
    fireEvent.click(screen.getByRole('button', { name: /^Bravo/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove Bravo' }));
    expect(latest.companies).toHaveLength(41);
    expect((screen.getByLabelText('Company name') as HTMLInputElement).value).toBe('Newest');
  });
});

describe('the list behind it', () => {
  it('puts free months that end soonest first, and counts a day too late as paying', () => {
    const companies = [client(1), client(2, { freeUntil: '2027-03-01' }), client(3, { freeUntil: '2027-01-10' }), client(4, { freeUntil: '2027-01-09' }), client(5, { on: false })];
    const { order } = arrange(companies, { ...defaultSettings(), companies }, { ...ask, sort: 'plan' }, DAY);
    expect(order).toEqual([2, 1, 0, 3, 4]);
  });
  it('says what keeps Janet from a company', () => {
    const settings = defaultSettings();
    expect(statusOf(client(1, { allowed: [] }), settings)).toBe('no_provider');
    expect(statusOf({ ...own('HK'), countries: ['HK'] }, settings)).toBe('no_provider');
    expect(statusOf({ ...own('New'), mailboxes: [] }, settings)).toBe('unfinished');
    expect(statusOf(client(1, { countries: [] }), settings)).toBe('country');
  });
  it('shortens the page numbers', () => {
    expect(pageNumbers(1, 50)).toEqual([1, 2, '…', 50]);
    expect(pageNumbers(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
  it('keeps every company when it saves, also above 5,000', () => {
    expect(parseSettings({ ...defaultSettings(), companies: many(5200) }).companies).toHaveLength(5200);
  });
});
