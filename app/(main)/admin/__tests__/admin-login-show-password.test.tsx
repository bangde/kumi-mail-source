import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

// The admin password is long and random: an eye button shows what was typed.

vi.mock('@/hooks/use-config', () => ({ useConfig: () => ({ appName: 'Webmail' }) }));
vi.mock('@/hooks/use-document-title', () => ({ useDocumentTitle: () => {} }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));
vi.mock('next-intl', async () => (await import('@/lib/__tests__/helpers/next-intl')).english());
vi.mock('@/lib/auth/active-account-slot', () => ({ getAccountSlotsActiveFirst: () => [] }));
vi.mock('@/lib/browser-navigation', () => ({
  apiFetch: vi.fn(),
  getPathPrefix: () => '',
  withBasePath: (href: string) => href,
}));

const { AdminLoginForm } = await import('../login/_login-form');

describe('admin sign-in show password', () => {
  it('hides the password until the eye is pressed, and hides it again', () => {
    render(<AdminLoginForm passwordLogin sso={false} />);
    const input = screen.getByLabelText('Password') as HTMLInputElement;
    const eye = screen.getByRole('button', { name: 'Show password' });
    expect(input.type).toBe('password');
    expect(eye.getAttribute('aria-pressed')).toBe('false');

    fireEvent.click(eye);
    expect(input.type).toBe('text');
    expect(eye.getAttribute('aria-pressed')).toBe('true');
    expect(eye.getAttribute('title')).toBe('Hide password');

    fireEvent.click(eye);
    expect(input.type).toBe('password');
  });

  it('does not submit the form when the eye is pressed', () => {
    const onSubmit = vi.fn((e: Event) => e.preventDefault());
    const { container } = render(<AdminLoginForm passwordLogin sso={false} />);
    container.querySelector('form')!.addEventListener('submit', onSubmit);
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: 'x' } });
    fireEvent.click(screen.getByRole('button', { name: 'Show password' }));
    expect(onSubmit).not.toHaveBeenCalled();
  });
});
