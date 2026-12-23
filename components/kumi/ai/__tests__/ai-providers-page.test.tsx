import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PROVIDER_IDS, type ProviderId } from '@/lib/kumi/assistant/catalog';
import { defaultSettings } from '@/lib/kumi/assistant/settings';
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
    lockedOff: false, noThirdParty: false, readOnly: false, country: 'TH', userLimit: 200,
  };
  apiFetch.mockReset().mockImplementation(async (_url: string, init: RequestInit) => {
    const body = init.body ? JSON.parse(String(init.body)) : {};
    if (init.method !== 'GET') sent.push({ method: init.method!, body });
    if (init.method === 'PUT') view = { ...view, settings: body };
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
  it('shows why nobody gets the AI while the server locks it off', async () => {
    view.lockedOff = true;
    render(<AiProvidersPage />);
    expect(await screen.findByText(/Locked off by KUMI_ASSISTANT_AI/)).toBeInTheDocument();
  });
  it('marks a provider whose rules leave out a company\'s country', async () => {
    view.settings.companies = [{ name: 'HK office', mailboxes: ['*@hk.test'], countries: ['HK'], allowed: ['claude'] }];
    render(<AiProvidersPage />);
    const company = within(await screen.findByTestId('ai-company'));
    expect(company.getAllByText('Not for HK').length).toBeGreaterThan(2);
    const countries = company.getByLabelText('HK office: countries') as HTMLInputElement;
    fireEvent.change(countries, { target: { value: 'th, ' } });
    expect(countries.value).toBe('TH, ');
    expect(company.queryByText(/^Not for/)).toBeNull();
  });
});
