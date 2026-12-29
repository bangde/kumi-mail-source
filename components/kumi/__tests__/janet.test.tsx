import { act, fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { JanetStatus } from '@/lib/kumi/assistant/config';

const answer = vi.hoisted(() => ({ value: null as null | JanetStatus }));
const apiFetch = vi.hoisted(() => vi.fn());
const offers = vi.hoisted(() => [{ pluginId: 'kumi-assistant' }, { pluginId: 'other' }]);
vi.mock('next-intl', () => ({ useLocale: () => 'en', useTranslations: () => (key: string) => key }));
vi.mock('@/lib/browser-navigation', async (original) => ({ ...(await original<object>()), apiFetch }));
vi.mock('@/lib/plugin-sandbox/registry', async (original) => ({ ...(await original<object>()), offersForSlot: () => offers, subscribe: () => () => {} }));

const { useAuthStore } = await import('@/stores/auth-store');
const { usePluginStore } = await import('@/stores/plugin-store');
const { usePluginSlotOffers } = await import('@/hooks/use-plugin-slot-offers');
const { useJanetHidden, useJanetStore } = await import('@/hooks/use-janet-status');
const { JanetSettings } = await import('../janet-settings');

const shown = async (status: JanetStatus | null) => {
  answer.value = status;
  const { result } = renderHook(() => usePluginSlotOffers('email-detail-sidebar'));
  await waitFor(() => expect(apiFetch).toHaveBeenCalled());
  await act(async () => {});
  return result.current.map((o) => o.pluginId);
};

beforeEach(() => {
  apiFetch.mockReset().mockImplementation(async () => (answer.value
    ? new Response(JSON.stringify(answer.value), { status: 200 })
    : new Response('{}', { status: 500 })));
  useJanetStore.setState({ account: null, status: null });
  useAuthStore.setState({ activeAccountId: 'a1', client: { getAuthHeader: () => 'Basic x', getUsername: () => 'a@kumi.test' } as never });
  usePluginStore.setState({ plugins: [{ id: 'kumi-assistant', enabled: true }] as never });
});

describe('Janet\'s panel', () => {
  it('is left out, and other plugins\' are not, for a mailbox without access, after a no, and without an answer', async () => {
    expect(await shown({ ai: 'off', twenty: 'off' })).toEqual(['other']);
    useJanetStore.setState({ account: null, status: null });
    expect(await shown({ ai: 'declined', twenty: 'off', to: ['Google'] })).toEqual(['other']);
    useJanetStore.setState({ account: null, status: null });
    expect(await shown(null)).toEqual(['other']);
  });
  it('is there for the welcome, for Twenty alone and for an admin', async () => {
    for (const status of [{ ai: 'ask', twenty: 'off', to: ['Google'] }, { ai: 'off', twenty: 'ready' }, { ai: 'off', twenty: 'off', adminUrl: 'https://x.test/admin/ai-providers' }] as JanetStatus[]) {
      useJanetStore.setState({ account: null, status: null });
      expect(await shown(status)).toEqual(['kumi-assistant', 'other']);
    }
  });
  it('asks nothing for other slots', () => {
    renderHook(() => usePluginSlotOffers('email-banner'));
    expect(apiFetch).not.toHaveBeenCalled();
  });
});

describe('Settings', () => {
  it('has no Janet where the admin allows none', async () => {
    answer.value = { ai: 'off', twenty: 'off' };
    const { container } = render(<JanetSettings />);
    await waitFor(() => expect(useJanetStore.getState().status).not.toBeNull());
    expect(container).toBeEmptyDOMElement();
    expect(renderHook(() => useJanetHidden([{ id: 'kumi-assistant' }])).result.current).toBe(true);
  });
  it('names who gets the email and turns Janet off', async () => {
    answer.value = { ai: 'ready', twenty: 'off', to: ['Google'] };
    render(<JanetSettings />);
    const control = await screen.findByRole('switch');
    expect(screen.getByText(/sends that email conversation to Google's AI\./)).toBeInTheDocument();
    answer.value = { ai: 'declined', twenty: 'off', to: ['Google'] };
    fireEvent.click(control);
    await waitFor(() => expect(control).toHaveAttribute('aria-checked', 'false'));
    expect(JSON.parse(apiFetch.mock.calls.at(-1)![1].body)).toEqual({ action: 'turn-off' });
  });
});
