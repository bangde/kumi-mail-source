import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// Kumi Mail with its frame switched on (the unit tests otherwise run with
// NEXT_PUBLIC_KUMI_SHELL=off, Bulwark's own pages): two-step sign-in and
// "Inbox (4) · Kumi Mail" tab titles.
vi.mock('@/components/kumi/flag', () => ({ KUMI_SHELL: true }));
vi.mock('next/navigation', () => ({
  useParams: () => ({ locale: 'en' }),
  useSearchParams: () => new URLSearchParams(''),
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/login',
}));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
  usePathname: () => '/login',
  Link: ({ children }: { children: React.ReactNode }) => children,
}));
const signup = vi.hoisted(() => ({ url: '' }));
vi.mock('@/hooks/use-config', () => ({
  useConfig: () => ({
    appName: 'Kumi Mail', isLoading: false, error: null,
    jmapServerUrl: 'https://mail.kumi.test', jmapServers: [], jmapServerAutoPickByDomain: false,
    oauthEnabled: false, oauthOnly: false, allowCustomJmapEndpoint: false,
    loginShowHeading: true, loginShowSubtitle: true, signupUrl: signup.url,
  }),
}));

const { default: LoginPage } = await import('@/app/(main)/[locale]/login/page');
const { formatTabTitle } = await import('@/lib/tab-title');

beforeEach(() => {
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })));
});

describe('Kumi two-step sign-in', () => {
  it('asks for the address first, then the password, and can go back', async () => {
    render(<LoginPage />);
    expect(document.querySelector('.login-footer')).toHaveTextContent('Kumi Mail is part of the Kumi family, by S.J Consulting Group Asia Company Limited.');
    expect(document.querySelector('.kumi-login-family a')).toHaveAttribute('href', 'https://sjconsultinggroup.com');
    const next = await waitFor(() => {
      const button = document.querySelector('[data-testid="kumi-login-next"]');
      expect(button).not.toBeNull();
      return button as HTMLButtonElement;
    }, { timeout: 10000 });
    const form = document.querySelector('form[data-kumi-step]')!;
    expect(form.getAttribute('data-kumi-step')).toBe('email');
    expect((document.getElementById('password') as HTMLInputElement).closest('[hidden]')).not.toBeNull();

    // No address: stays on step one.
    fireEvent.click(next);
    expect(form.getAttribute('data-kumi-step')).toBe('email');

    fireEvent.change(document.getElementById('username')!, { target: { value: 'dana@kumi.test' } });
    fireEvent.click(next);
    await waitFor(() => expect(form.getAttribute('data-kumi-step')).toBe('password'));
    const password = document.getElementById('password') as HTMLInputElement;
    expect(password.closest('[hidden]')).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(password));
    expect(document.querySelector('[data-testid="login-submit"]')).not.toBeNull();
    expect(document.body.textContent).toContain('dana@kumi.test');
  }, 30_000);

  it('leads to the sign-up from the address step, only when there is one', async () => {
    const link = () => document.querySelector('.kumi-login-new a');
    const { unmount } = render(<LoginPage />);
    await waitFor(() => expect(document.querySelector('[data-testid="kumi-login-next"]')).not.toBeNull(), { timeout: 10000 });
    expect(link()).toBeNull();
    unmount();
    signup.url = 'https://start.kumi.test';
    render(<LoginPage />);
    await waitFor(() => expect(link()).toHaveAttribute('href', 'https://start.kumi.test'), { timeout: 10000 });
    expect(link()).toHaveTextContent('Create account');
    fireEvent.change(document.getElementById('username')!, { target: { value: 'dana@kumi.test' } });
    fireEvent.click(document.querySelector('[data-testid="kumi-login-next"]')!);
    await waitFor(() => expect(link()).toBeNull());
  }, 30_000);
});

describe('Kumi tab titles', () => {
  it('leave the account out and use a middle dot', () => {
    expect(formatTabTitle('Inbox (4)', 'me@kumi.test', 'Kumi Mail')).toBe('Inbox (4) · Kumi Mail');
    expect(formatTabTitle(null, 'me@kumi.test', 'Kumi Mail')).toBe('Kumi Mail');
  });
});
