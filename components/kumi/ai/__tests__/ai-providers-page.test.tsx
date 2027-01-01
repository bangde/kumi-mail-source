import { existsSync } from 'node:fs';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PROVIDERS, PROVIDER_IDS, type ProviderId } from '@/lib/kumi/assistant/catalog';
import { defaultSettings } from '@/lib/kumi/assistant/settings';
import { COUNTRIES, countryName, findCountries, unlisted } from '../countries';
import type { AiView } from '../types';

const apiFetch = vi.hoisted(() => vi.fn());
vi.mock('@/lib/browser-navigation', async (orig) => ({
  ...(await orig<typeof import('@/lib/browser-navigation')>()),
  apiFetch: (...args: unknown[]) => apiFetch(...args),
}));
vi.mock('@/components/admin/feedback', () => ({ useAdminFeedback: () => vi.fn() }));
const { AiProvidersPage } = await import('../ai-providers-page');

const KEY = 'sk-very-secret-key-abcd';
const NONE = { requests: 0, inputTokens: 0, outputTokens: 0, cost: 0 };
let view: AiView;
let sent: { method: string; body: Record<string, unknown> }[];
const each = <T,>(of: (id: ProviderId) => T) => Object.fromEntries(PROVIDER_IDS.map((id) => [id, of(id)])) as Record<ProviderId, T>;
const answers: Record<string, unknown> = {
  claude: { ok: true, text: 'Claude says', model: 'c', ms: 900, inputTokens: 10, outputTokens: 5, cost: 0.01 },
  openai: { ok: true, text: 'OpenAI says', model: 'o', ms: 400, inputTokens: 10, outputTokens: 5, cost: 0.02 },
  deepseek: { ok: false, code: 'sign_in', detail: 'HTTP 401' },
};

beforeEach(() => {
  sent = [];
  const ready = ['claude', 'openai', 'deepseek'];
  view = {
    settings: defaultSettings(),
    keys: each((id) => (ready.includes(id) ? { state: 'saved' as const, ready: true, hint: 'abcd' } : { state: 'missing' as const, ready: false })),
    usage: each(() => ({ today: NONE, last30: NONE })),
    lockedOff: false, noThirdParty: false, readOnly: false, country: 'TH', userLimit: 200, freeSpent: 1.5,
  };
  apiFetch.mockReset().mockImplementation(async (_url: string, init: RequestInit) => {
    const body = init.body ? JSON.parse(String(init.body)) : {};
    if (init.method !== 'GET') sent.push({ method: init.method!, body });
    if (init.method === 'PUT') view = { ...view, settings: body };
    if (body.action === 'models') return Response.json({ ok: true, models: ['gpt-6.2-sol', 'other-one', 'other-two'] });
    if (body.action === 'try') return Response.json(answers[body.provider]);
    return Response.json(view);
  });
});

const card = (id: ProviderId) => screen.findByTestId(`ai-provider-${id}`);

describe('AI providers page', () => {
  it('sends a new key once and clears the field', async () => {
    render(<AiProvidersPage />);
    const grok = within(await card('grok'));
    fireEvent.click(grok.getByRole('button', { name: 'Set up' }));
    const field = grok.getByLabelText('Grok key') as HTMLInputElement;
    expect(field.type).toBe('password');
    fireEvent.change(field, { target: { value: KEY } });
    fireEvent.click(grok.getByRole('button', { name: 'Save key' }));
    await waitFor(() => expect(field.value).toBe(''));
    expect(sent).toEqual([{ method: 'POST', body: { action: 'set-key', provider: 'grok', key: KEY } }]);
  });
  it('shows every loaded model, also when one is already chosen', async () => {
    render(<AiProvidersPage />);
    const openai = within(await card('openai'));
    fireEvent.click(openai.getByRole('button', { name: 'Set up' }));
    fireEvent.click(openai.getByRole('button', { name: 'Load list' }));
    expect(await openai.findByText(/3 models found/)).toBeInTheDocument();
    const menu = openai.getByLabelText('OpenAI model') as HTMLSelectElement;
    expect([...menu.options].map((o) => o.value)).toEqual(expect.arrayContaining([view.settings.providers.openai.model, 'other-one', 'other-two']));
    fireEvent.change(menu, { target: { value: 'other-two' } });
    expect(menu.value).toBe('other-two');
    expect(openai.getByText('Save your changes first, then load the list.')).toBeInTheDocument();
    fireEvent.change(menu, { target: { value: [...menu.options].at(-1)!.value } });
    fireEvent.change(openai.getByLabelText('OpenAI model'), { target: { value: 'my-own' } });
    fireEvent.click(openai.getByRole('button', { name: 'Back to the list' }));
    expect((openai.getByLabelText('OpenAI model') as HTMLSelectElement).value).toBe('my-own');
  });
  it('never calls a provider without a key the main one', async () => {
    view.keys.claude = { state: 'missing', ready: false };
    view.settings.providers.openai.inUse = true;
    render(<AiProvidersPage />);
    expect(within(await card('claude')).getByText('On, but skipped')).toBeInTheDocument();
    expect(within(await card('claude')).queryByText('Main')).toBeNull();
    expect(within(await card('openai')).getByText('Main')).toBeInTheDocument();
  });
  it('counts a test at once', async () => {
    render(<AiProvidersPage />);
    const openai = within(await card('openai'));
    fireEvent.click(openai.getByRole('button', { name: 'Set up' }));
    view = { ...view, usage: { ...view.usage, openai: { today: { ...NONE, requests: 1 }, last30: NONE } } };
    fireEvent.click(openai.getByRole('button', { name: 'Test' }));
    expect(await openai.findByText(/It works/)).toBeInTheDocument();
    expect(await openai.findByText(/1 request today/)).toBeInTheDocument();
  });
  it('says when the sign-in has run out, and keeps the typed key', async () => {
    render(<AiProvidersPage />);
    const grok = within(await card('grok'));
    fireEvent.click(grok.getByRole('button', { name: 'Set up' }));
    const field = grok.getByLabelText('Grok key') as HTMLInputElement;
    fireEvent.change(field, { target: { value: KEY } });
    apiFetch.mockResolvedValueOnce(Response.json({ error: 'Session expired' }, { status: 401 }));
    fireEvent.click(grok.getByRole('button', { name: 'Save key' }));
    expect(await grok.findByText(/Your admin sign-in has run out/)).toBeInTheDocument();
    expect(field.value).toBe(KEY);
  });
  it('says why a list can\'t be loaded', async () => {
    render(<AiProvidersPage />);
    const grok = within(await card('grok'));
    fireEvent.click(grok.getByRole('button', { name: 'Set up' }));
    expect(grok.getByRole('button', { name: 'Load list' })).toBeDisabled();
    expect(grok.getByText('Save a key first, then load the list.')).toBeInTheDocument();
    const cloud = within(await card('gemini-cloud'));
    fireEvent.click(cloud.getByRole('button', { name: 'Set up' }));
    expect(cloud.queryByRole('button', { name: 'Load list' })).toBeNull();
    expect(cloud.getByText('Google Cloud gives no list to load.')).toBeInTheDocument();
  });
  it('compares the ready providers side by side and puts the best one first', async () => {
    render(<AiProvidersPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Compare' }));
    const openai = within(await screen.findByTestId('ai-answer-openai'));
    expect(await openai.findByText('OpenAI says')).toBeInTheDocument();
    expect(openai.getByText(/fastest/)).toBeInTheDocument();
    expect(within(screen.getByTestId('ai-answer-claude')).getByText(/cheapest/)).toBeInTheDocument();
    expect(within(screen.getByTestId('ai-answer-deepseek')).getByText(/refused the key/)).toBeInTheDocument();
    expect(screen.queryByTestId('ai-answer-grok')).toBeNull();

    fireEvent.click(openai.getByRole('button', { name: 'Make main' }));
    expect(within(await card('openai')).getByText('Main')).toBeInTheDocument();
    expect(within(await card('claude')).getByText('Backup 1')).toBeInTheDocument();
    expect(sent.some((s) => s.method === 'PUT')).toBe(false);
    expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled();
  });
  it('notes a client\'s yes at once, and keeps the page\'s other edits', async () => {
    const client = { client: 'm12', name: 'Acme', mailboxes: ['*@acme.test'], countries: ['HK'], allowed: ['gemini-cloud' as const], on: true };
    view.settings.companies = [client];
    render(<AiProvidersPage />);
    fireEvent.click(await screen.findByRole('button', { name: /^Acme/ }));
    const entry = within(screen.getByTestId('ai-client'));
    expect(entry.getByText(/clients from Hong Kong don't get Janet/)).toBeInTheDocument();
    fireEvent.click(entry.getByRole('checkbox', { name: 'DeepSeek' }));
    fireEvent.change(entry.getByLabelText('Acme: who said yes'), { target: { value: 'Ann' } });
    fireEvent.change(entry.getByLabelText('Acme: the day of the yes'), { target: { value: '2026-12-30' } });
    fireEvent.blur(entry.getByLabelText('Acme: the day of the yes'));
    const agreed = { by: 'Ann', on: '2026-12-30' };
    apiFetch.mockResolvedValueOnce(Response.json({ ...view, settings: { ...view.settings, companies: [{ ...client, agreed }] } }));
    fireEvent.click(entry.getByRole('button', { name: 'Note the yes' }));
    expect(await entry.findByText(/Said yes to Janet: Ann, 2026-12-30/)).toBeInTheDocument();
    expect(entry.getByRole('checkbox', { name: 'DeepSeek' })).toBeChecked();
  });
  it('shows why nobody gets the AI while the server locks it off', async () => {
    view.lockedOff = true;
    render(<AiProvidersPage />);
    expect(await screen.findByText(/Locked off on the server for now/)).toBeInTheDocument();
  });
  it('marks a provider whose rules leave out a company\'s country', async () => {
    view.settings.companies = [{ name: 'HK office', mailboxes: ['*@hk.test'], countries: ['HK'], allowed: ['claude'] }];
    render(<AiProvidersPage />);
    fireEvent.click(await screen.findByRole('button', { name: /^HK office/ }));
    const company = within(screen.getByTestId('ai-company'));
    expect(company.getAllByText('Not for Hong Kong').length).toBeGreaterThan(2);
    fireEvent.click(company.getByRole('button', { name: 'Add a country for HK office' }));
    const panel = within(company.getByRole('group', { name: 'HK office: countries' }));
    fireEvent.change(panel.getByLabelText('Find a country'), { target: { value: 'thai' } });
    fireEvent.click(panel.getByRole('checkbox', { name: 'Thailand' }));
    fireEvent.click(company.getByRole('button', { name: 'Remove Hong Kong' }));
    expect(company.queryByText(/^Not for/)).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /save.?changes/i }));
    await waitFor(() => expect(sent.at(-1)?.method).toBe('PUT'));
    expect((sent.at(-1)!.body.companies as { countries: string[] }[])[0].countries).toEqual(['TH']);
  });

  it('picks a provider\'s countries by name, and warns about one its rules leave out', async () => {
    render(<AiProvidersPage />);
    const claude = within(await card('claude'));
    fireEvent.click(claude.getByRole('button', { name: 'Set up' }));
    expect(claude.getByText('Hong Kong: not allowed')).toBeInTheDocument();
    expect(claude.getByText('and 23 other countries')).toBeInTheDocument();
    fireEvent.click(claude.getByRole('button', { name: 'Change the countries for Claude' }));
    fireEvent.click(claude.getByRole('checkbox', { name: 'Hong Kong' }));
    expect(claude.getByRole('status')).toHaveTextContent('Hong Kong is not in the suggested list. Anthropic may not allow it');
    expect(claude.queryByText('Hong Kong: not allowed')).toBeNull();
    // A region opens with the chosen ones first, and a tick doesn't move them.
    fireEvent.click(claude.getByRole('button', { name: /^Oceania/ }));
    expect(claude.getAllByRole('checkbox').slice(2, 5).map((box) => box.closest('label')!.textContent)).toEqual(['Australia', 'New Zealand', 'Cook Islands']);
    fireEvent.click(claude.getByRole('checkbox', { name: 'Australia' }));
    expect(claude.getAllByRole('checkbox')[2].closest('label')).toHaveTextContent('Australia');
    fireEvent.click(claude.getByRole('button', { name: 'Back to the suggested list' }));
    expect(claude.getByText('Hong Kong: not allowed')).toBeInTheDocument();
    fireEvent.click(claude.getByRole('button', { name: 'Done' }));
    expect(claude.getByRole('button', { name: 'Change the countries for Claude' })).toHaveFocus();
    expect(claude.queryByLabelText('Find a country')).toBeNull();
  });
});

describe('countries', () => {
  it('has a flag for every country, none twice, and every country the providers suggest', () => {
    expect(new Set(COUNTRIES).size).toBe(COUNTRIES.length);
    expect(COUNTRIES.filter((code) => !existsSync(`public/branding/kumi/flags/${code.toLowerCase()}.svg`) || countryName(code) === code)).toEqual([]);
    expect(PROVIDER_IDS.flatMap((id) => unlisted(PROVIDERS[id].countries)).filter((code) => code !== '*')).toEqual([]);
  });
  it('finds by part of the name, without accents, and by code', () => {
    expect(findCountries(' turk')).toEqual(expect.arrayContaining(['TR', 'TM']));
    expect(findCountries('cote')).toEqual(['CI']);
    expect(findCountries('hk')).toEqual(['HK']);
    expect(findCountries('zzz')).toEqual([]);
  });
});
