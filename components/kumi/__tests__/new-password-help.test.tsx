import { useState } from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import ChangePasswordPage from '@/app/(main)/admin/change-password/page';
import { MakePassword, PasswordStrengthBar } from '../new-password-help';

vi.mock('next-intl', () => ({ useTranslations: () => (key: string) => key }));
vi.mock('@/components/admin/feedback', () => ({ useAdminFeedback: () => vi.fn() }));
vi.mock('@/components/admin/page-header', () => ({ AdminPageHeader: () => null }));

const writeText = vi.fn(async () => {});
beforeEach(() => {
  writeText.mockClear();
  Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
});

function Field() {
  const [password, setPassword] = useState('');
  return (
    <>
      <input aria-label="new" value={password} onChange={(e) => setPassword(e.target.value)} />
      <PasswordStrengthBar id="says" password={password} own={['montgomery']} />
      <MakePassword password={password} onMake={setPassword} />
    </>
  );
}
const type = (value: string) => fireEvent.change(screen.getByLabelText('new'), { target: { value } });

describe('new password help', () => {
  it('says how strong the typed password is', () => {
    render(<Field />);
    const says = screen.getByRole('status');
    expect(says).toHaveTextContent('hint');
    type('montgomery1');
    expect(says).toHaveTextContent('weak');
    type('river-lamp-stone');
    expect(says).toHaveTextContent('medium');
    type('correct horse battery staple');
    expect(says).toHaveTextContent('strong');
  });

  it('shows the made password to copy until another one is typed', async () => {
    render(<Field />);
    fireEvent.click(screen.getByRole('button', { name: 'make' }));
    const made = (screen.getByLabelText('new') as HTMLInputElement).value;
    expect(screen.getByText(made)).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('strong');
    fireEvent.click(screen.getByRole('button', { name: 'copy' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'copied' })).toBeInTheDocument());
    expect(writeText).toHaveBeenCalledWith(made);
    type('something else');
    expect(screen.queryByText('save_now')).toBeNull();
  });
});

describe("the admin's change password page", () => {
  it('opens and closes the two new fields together, the current one on its own', () => {
    render(<ChangePasswordPage />);
    const kinds = () => ['current', 'new', 'confirm'].map((label) => screen.getByLabelText(label).getAttribute('type'));
    expect(kinds()).toEqual(['password', 'password', 'password']);
    fireEvent.click(screen.getAllByRole('button', { name: 'show_password' })[2]);
    expect(kinds()).toEqual(['password', 'text', 'text']);
    fireEvent.click(screen.getByRole('button', { name: 'show_password' }));
    expect(kinds()).toEqual(['text', 'text', 'text']);
  });

  it('fills both new fields with the made password and shows it', () => {
    render(<ChangePasswordPage />);
    fireEvent.click(screen.getByRole('button', { name: 'make' }));
    const [one, two] = ['new', 'confirm'].map((label) => screen.getByLabelText(label) as HTMLInputElement);
    expect(one.value).toHaveLength(19);
    expect(two.value).toBe(one.value);
    expect(one.type).toBe('text');
  });
});
