import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { renderMailSearchBar, type MailSearchBarProps } from '@/components/mail/mail-search-bar';

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key, useLocale: () => 'en' }));

// Under the Kumi frame the list header shows Refresh beside the folder name, as Gmail does.
function header(over: Partial<MailSearchBarProps> = {}) {
  const props = {
    activeEmails: [], client: {}, isManualRefreshing: false, isMobile: false, isScheduledView: false,
    kumiShell: true, kumiTitle: 'Inbox', mailboxes: [], mobileSearchOpen: false, mvShell: false,
    searchFilters: {}, searchQuery: '', selectedEmailKeys: new Set(), selectedMailbox: 'inbox',
    handleManualRefresh: vi.fn(async () => {}), t: (key: string) => key,
    ...over,
  } as unknown as MailSearchBarProps;
  render(<>{renderMailSearchBar(props)}</>);
  return props;
}

describe('Kumi list header refresh', () => {
  it('fetches mail when pressed', () => {
    const props = header();
    fireEvent.click(screen.getByRole('button', { name: 'common.refresh' }));
    expect(props.handleManualRefresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'common.refresh' }).querySelector('svg')).not.toBeNull();
  });
  it('waits while a refresh is running', () => {
    header({ isManualRefreshing: true });
    const button = screen.getByRole('button', { name: 'common.refresh' });
    expect(button).toBeDisabled();
    expect(button.querySelector('svg')).toHaveClass('animate-spin');
  });
  it('is not shown outside the Kumi frame', () => {
    header({ kumiShell: false });
    expect(screen.queryByRole('button', { name: 'common.refresh' })).toBeNull();
  });
});
