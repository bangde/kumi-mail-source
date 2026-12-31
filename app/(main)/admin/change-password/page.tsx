'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2 } from '@/components/icons';
import { navigateAdmin } from '@/hooks/use-admin-navigation';
import { apiFetch } from '@/lib/browser-navigation';
import { Button } from '@/components/ui/button';
import { PasswordInput } from '@/components/ui/password-input';
import { MakePassword, PasswordStrengthBar } from '@/components/kumi/new-password-help';
import { AdminPageHeader } from '@/components/admin/page-header';
import { useAdminFeedback } from '@/components/admin/feedback';
import { inputClass } from '@/components/admin/config-items';
import { MIN_PASSWORD_LENGTH } from '@/lib/password-strength';
import { useTimeoutWhileMounted } from '@/hooks/use-timeout-while-mounted';

export default function ChangePasswordPage() {
  const t = useTranslations('admin.password');
  // The same field names as the user's own password change.
  const tFields = useTranslations('settings.security.password');
  const tShell = useTranslations('admin.shell');
  const tSidebar = useTranslations('sidebar');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showNew, setShowNew] = useState(false);
  const setMessage = useAdminFeedback();
  const [loading, setLoading] = useState(false);
  const later = useTimeoutWhileMounted();

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      setMessage({ type: 'error', text: t('too_short') });
      return;
    }
    if (newPassword !== confirmPassword) {
      setMessage({ type: 'error', text: t('mismatch') });
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch('/api/admin/change-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ currentPassword, newPassword }),
      });

      if (res.ok) {
        setMessage({ type: 'success', text: t('changed') });
        setCurrentPassword('');
        setNewPassword('');
        setConfirmPassword('');
        setShowNew(false);
        later(() => navigateAdmin('/admin'), 2000);
      } else {
        const data = await res.json().catch(() => ({}));
        setMessage({ type: 'error', text: data.error || t('failed') });
      }
    } catch {
      setMessage({ type: 'error', text: t('failed') });
    } finally {
      setLoading(false);
    }
  }

  const label = 'text-sm font-medium text-foreground';
  const fresh = {
    required: true, minLength: MIN_PASSWORD_LENGTH, autoComplete: 'new-password',
    className: inputClass, shown: showNew, onShownChange: setShowNew,
  };

  return (
    <div className="max-w-md">
      <AdminPageHeader title={tShell('change_password')} description={t('description')} back={{ href: '/admin', label: tSidebar('admin') }} />


      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="password-current" className={label}>{tFields('current')}</label>
          <PasswordInput
            id="password-current" value={currentPassword} onChange={(e) => setCurrentPassword(e.target.value)}
            required autoComplete="current-password" className={inputClass}
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="password-new" className={label}>{tFields('new')}</label>
          <PasswordInput
            id="password-new" value={newPassword} onChange={(e) => setNewPassword(e.target.value)}
            aria-describedby="password-strength" {...fresh}
          />
          <PasswordStrengthBar id="password-strength" password={newPassword} />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="password-confirm" className={label}>{tFields('confirm')}</label>
          <PasswordInput id="password-confirm" value={confirmPassword} onChange={(e) => setConfirmPassword(e.target.value)} {...fresh} />
        </div>
        <MakePassword password={newPassword} onMake={(made) => { setNewPassword(made); setConfirmPassword(made); setShowNew(true); }} />

        <Button type="submit" size="sm" disabled={loading} className="gap-2">
          {loading && <Loader2 className="h-4 w-4 animate-spin" />}
          {tShell('change_password')}
        </Button>
      </form>
    </div>
  );
}
