import React from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

// The Kumi frame: the top bar has everything the left rail had, and the frame
// shows on a desktop in the default layout only.

const push = vi.fn();
let pathname = '/';
let admin = false;
let helpUrl = '';
vi.mock('next-intl', () => ({
  useTranslations: () => (key: string, params?: Record<string, unknown>) => (params ? `${key}:${Object.values(params).join(',')}` : key),
  useLocale: () => 'en',
}));
vi.mock('@/components/layout/account-switcher', () => ({ AccountSwitcher: () => <button type="button">account</button> }));
vi.mock('@/components/notifications/notification-center', () => ({ NotificationBell: () => <button type="button">bell</button> }));
vi.mock('@/components/plugins/plugin-actions', () => ({ PluginActions: () => null }));
vi.mock('@/components/search/search-box', () => ({ SearchBox: ({ trailing }: { trailing?: React.ReactNode }) => <div data-testid="search">{trailing}</div> }));
vi.mock('@/hooks/use-all-inboxes-unread', () => ({ useAllInboxesUnread: () => 4 }));
vi.mock('@/hooks/use-config', () => ({ useConfig: () => ({ appName: 'Kumi Mail', appLogoDarkUrl: '/dark.svg', appLogoLightUrl: '/light.svg', helpUrl }) }));
vi.mock('@/hooks/use-stalwart-admin', () => ({ useStalwartAdmin: () => admin }));
vi.mock('@/i18n/navigation', () => ({
  useRouter: () => ({ push }),
  usePathname: () => pathname,
  Link: ({ children, href, onClick, ...rest }: { children: React.ReactNode; href: string; onClick?: (e: React.MouseEvent) => void }) => (
    <a href={href} onClick={(e) => { onClick?.(e); e.preventDefault(); }} {...rest}>{children}</a>
  ),
}));

const { KumiTopBar } = await import('../kumi-top-bar');
const pages = await import('@/lib/plugin-sandbox/pages');
const { useAuthStore } = await import('@/stores/auth-store');
const { useCalendarStore } = await import('@/stores/calendar-store');
const { useSettingsStore } = await import('@/stores/settings-store');
const { useUpdateStore } = await import('@/stores/update-store');

beforeEach(() => {
  push.mockClear();
  pathname = '/';
  admin = false;
  helpUrl = '';
  act(() => {
    pages.resetPages();
    useUpdateStore.setState({ startPolling: vi.fn() } as never);
    useCalendarStore.setState({ supportsCalendar: true } as never);
    useAuthStore.setState({ client: { supportsContacts: () => true, supportsFiles: () => true } } as never);
    useSettingsStore.setState({ unreadCountStyle: 'count', interfaceLayout: 'default' } as never);
  });
});

describe('KumiTopBar', () => {
  it('lists the apps as tabs and marks the open one', () => {
    pathname = '/calendar';
    render(<KumiTopBar />);
    const tabs = screen.getByRole('navigation').querySelectorAll('a');
    expect([...tabs].map((a) => a.getAttribute('href'))).toEqual(['/', '/calendar', '/contacts', '/files']);
    expect([...tabs].filter((a) => a.getAttribute('aria-current') === 'page').map((a) => a.getAttribute('href'))).toEqual(['/calendar']);
    expect(tabs[0].getAttribute('aria-label')).toBe('name_unread:mail,4');
  });

  it('leaves out apps the server does not offer', () => {
    act(() => {
      useCalendarStore.setState({ supportsCalendar: false } as never);
      useAuthStore.setState({ client: { supportsContacts: () => false, supportsFiles: () => false } } as never);
    });
    render(<KumiTopBar />);
    expect(screen.getByRole('navigation').querySelectorAll('a')).toHaveLength(1);
  });

  it('keeps settings, notifications and the account in reach', () => {
    render(<KumiTopBar />);
    expect(screen.getByLabelText('settings').getAttribute('href')).toBe('/settings');
    expect(screen.getByText('bell')).toBeTruthy();
    expect(screen.getByText('account')).toBeTruthy();
  });

  it('has help right after the bell, in the reader\'s language and a new tab, only where it is set', () => {
    const { unmount } = render(<KumiTopBar />);
    expect(screen.queryByTestId('kumi-help')).toBeNull();
    unmount();
    helpUrl = 'https://m.example/help';
    render(<KumiTopBar />);
    const help = screen.getByRole('link', { name: 'Help (new_tab)' });
    expect(help.getAttribute('href')).toBe('https://m.example/help?lang=en');
    expect(help.getAttribute('target')).toBe('_blank');
    expect(help.previousElementSibling?.textContent).toBe('bell');
  });

  it('has the rest of the rail in the menu: plugin pages, shortcuts, admin', () => {
    admin = true;
    act(() => pages.setPluginPages('crm', 'CRM', [{ id: 'deals', title: 'Deals' }]));
    const onShowShortcuts = vi.fn();
    render(<KumiTopBar onShowShortcuts={onShowShortcuts} />);
    fireEvent.click(screen.getByLabelText('more_apps'));
    expect(screen.getByRole('menuitem', { name: /admin/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('menuitem', { name: /keyboard_shortcuts/ }));
    expect(onShowShortcuts).toHaveBeenCalledOnce();
    fireEvent.click(screen.getByLabelText('more_apps'));
    fireEvent.click(screen.getByRole('menuitem', { name: /Deals/ }));
    expect(push).toHaveBeenCalledOnce();
  });

  it('shows search only where the page passes one', () => {
    const { rerender } = render(<KumiTopBar />);
    expect(screen.queryByTestId('search')).toBeNull();
    const onToggleFilters = vi.fn();
    const none = () => {};
    rerender(<KumiTopBar search={{ query: '', onQueryChange: none, onSubmit: none, onClear: none, onSelectContact: none, onToggleFilters, filtersOpen: false, activeFilterCount: 2 }} />);
    fireEvent.click(screen.getByLabelText('toggle_filters'));
    expect(onToggleFilters).toHaveBeenCalledOnce();
  });
});

describe('useKumiShell', () => {
  async function shell(flag: string, layout: string, width: number, embedded: boolean) {
    vi.resetModules();
    vi.stubEnv('NEXT_PUBLIC_KUMI_SHELL', flag);
    vi.doMock('@/hooks/use-media-query', () => ({ useIsDesktop: () => width >= 600 }));
    vi.doMock('@/stores/settings-store', () => ({ useSettingsStore: (pick: (s: unknown) => unknown) => pick({ interfaceLayout: layout }) }));
    const { useKumiShell } = await import('../use-kumi-shell');
    const { renderHook } = await import('@testing-library/react');
    vi.unstubAllEnvs();
    return renderHook(() => useKumiShell(embedded)).result.current;
  }
  it('is on for a desktop in the default layout, and nowhere else', async () => {
    expect(await shell('', 'default', 1440, false)).toBe(true);
    expect(await shell('off', 'default', 1440, false)).toBe(false);
    expect(await shell('', 'mountain-view', 1440, false)).toBe(false);
    expect(await shell('', 'default', 390, false)).toBe(false);
    expect(await shell('', 'default', 1440, true)).toBe(false);
  });
});
