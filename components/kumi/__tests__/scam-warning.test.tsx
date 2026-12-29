import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { Email } from '@/lib/jmap/types';
import { useSettingsStore } from '@/stores/settings-store';
import en from '@/kumi/messages/en.json';

vi.unmock('next-intl');
vi.mock('../flag', () => ({ KUMI_SHELL: true }));
const { ScamWarning } = await import('../scam-warning');

const email = (over: object = {}) => ({
  id: 'e1', keywords: {}, subject: 'Hi', from: [{ name: 'HSBC Hong Kong', email: 'no-reply@secure-mailer.example' }], replyTo: [{ email: 'x@gmail.com' }],
  htmlBody: [{ partId: 'p', type: 'text/plain' }], textBody: [{ partId: 'p', type: 'text/plain' }],
  bodyValues: { p: { value: 'Our bank has changed. Please pay invoice 1. Please don\'t call.' } }, ...over,
}) as unknown as Email;
const show = (e: Email, onMoveToSpam?: () => void) => render(
  <NextIntlClientProvider locale="en" messages={en}><ScamWarning email={e} onMoveToSpam={onMoveToSpam} /></NextIntlClientProvider>);

describe('ScamWarning', () => {
  beforeEach(() => { localStorage.clear(); useSettingsStore.setState({ scamWarnings: true }); });
  afterEach(cleanup);

  it('names three signs first, then the rest', () => {
    const { container } = show(email());
    expect(screen.getByText('Be careful with this email.')).toBeTruthy();
    expect(container.querySelectorAll('[data-scam-sign]')).toHaveLength(3);
    fireEvent.click(screen.getByText('Show 1 more sign'));
    expect(container.querySelectorAll('[data-scam-sign]')).toHaveLength(4);
  });
  it('stays away after "It\'s real", for that message only', () => {
    show(email());
    fireEvent.click(screen.getByText("It's real"));
    expect(screen.queryByTestId('scam-warning')).toBeNull();
    cleanup(); show(email());
    expect(screen.queryByTestId('scam-warning')).toBeNull();
    cleanup(); show(email({ id: 'e2' }));
    expect(screen.getByTestId('scam-warning')).toBeTruthy();
  });
  it('moves to spam where that is possible', () => {
    const move = vi.fn();
    show(email(), move); fireEvent.click(screen.getByText('Move to Spam'));
    expect(move).toHaveBeenCalledOnce();
    cleanup(); show(email({ id: 'e3' }));
    expect(screen.queryByText('Move to Spam')).toBeNull();
  });
  it('is off with the switch, and quiet on ordinary mail', () => {
    show(email({ from: [{ name: 'May', email: 'may@cafe.example' }], replyTo: undefined, bodyValues: { p: { value: 'See you Friday' } } }));
    expect(screen.queryByTestId('scam-warning')).toBeNull();
    cleanup(); useSettingsStore.setState({ scamWarnings: false }); show(email());
    expect(screen.queryByTestId('scam-warning')).toBeNull();
  });
});
