'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Loader2, Password, Plus } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PasswordInput } from '@/components/ui/password-input';
import { TermInfo } from '@/components/ui/term';
import { CreatedSecret, CredentialRow } from '@/components/settings/credential-parts';
import { SectionTitle, useLabelIds } from '@/components/settings/security-section-parts';
import { useAccountSecurityStore } from '@/stores/account-security-store';
import { toast } from '@/stores/toast-store';

type Doing = { what: 'list' } | { what: 'create' } | { what: 'remove'; id: string; name: string };

/** What to tell someone whose password and code did not do it. */
export function useTypedCodeError(): (error: unknown, fallback: string) => string {
  const t = useTranslations('kumi_two_step');
  const tSecurity = useTranslations('settings.security');
  return (error, fallback) => {
    const message = error instanceof Error ? error.message : '';
    if (message === 'invalid_credentials') return t('wrong');
    if (message === 'totp_required') return tSecurity('totp.code_required');
    if (message === 'too_many_attempts') return t('too_many');
    // The other codes of the route say nothing to a user.
    return !message || /^[a-z_]+$/.test(message) || message.startsWith('HTTP ') ? fallback : message;
  };
}

/**
 * App passwords for a session with two-step sign-in on. It may not reach them,
 * so each look or change takes the password and a code.
 */
export function AppPasswordsWithCode() {
  const t = useTranslations('kumi_two_step');
  const tSecurity = useTranslations('settings.security');
  const tCommon = useTranslations('common');
  const labelFor = useLabelIds();
  const errorText = useTypedCodeError();
  const { appPasswords, appPasswordsWithCode, isSaving } = useAccountSecurityStore();
  const [doing, setDoing] = useState<Doing | null>(null);
  const [listed, setListed] = useState(false);
  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);

  const open = (next: Doing | null) => {
    setDoing(next);
    setName('');
    setPassword('');
    setCode('');
    setError(null);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!doing) return;
    setError(null);
    try {
      const answer = await appPasswordsWithCode(password, code, doing.what === 'list'
        ? { change: 'list-app-passwords' }
        : doing.what === 'create'
          ? { change: 'create-app-password', description: name.trim() }
          : { change: 'remove-app-password', id: doing.id });
      setListed(answer.listed);
      if (answer.secret) setSecret(answer.secret);
      if (doing.what === 'create') toast.success(tSecurity('app_passwords.added'));
      if (doing.what === 'remove') toast.success(tSecurity('app_passwords.removed'));
      open(null);
    } catch (err) {
      setCode('');
      setError(errorText(err, doing.what === 'create'
        ? tSecurity('app_passwords.add_error')
        : doing.what === 'remove' ? tSecurity('app_passwords.remove_error') : t('list_error')));
    }
  };

  const form = doing && (
    <form onSubmit={submit} className="p-3 bg-muted rounded-md space-y-3">
      {doing.what === 'remove' && (
        <p className="text-xs text-foreground">{tSecurity('app_passwords.delete_message', { name: doing.name })}</p>
      )}
      {doing.what === 'create' && (
        <div>
          <label htmlFor={labelFor('code-name')} className="text-xs text-muted-foreground mb-1 block">{tSecurity('app_passwords.name_label')}</label>
          <Input id={labelFor('code-name')} value={name} onChange={(e) => setName(e.target.value)} placeholder={tSecurity('app_passwords.name_placeholder')} required />
        </div>
      )}
      <div>
        <label htmlFor={labelFor('code-password')} className="text-xs text-muted-foreground mb-1 block">{tSecurity('password.current')}</label>
        <PasswordInput id={labelFor('code-password')} value={password} onChange={(e) => setPassword(e.target.value)} required autoComplete="current-password" />
      </div>
      <div>
        <label htmlFor={labelFor('code-code')} className="text-xs text-muted-foreground mb-1 block">{tSecurity('totp.verification_code')}</label>
        <Input id={labelFor('code-code')} value={code} onChange={(e) => setCode(e.target.value)} inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button
          type="submit"
          size="sm"
          variant={doing.what === 'remove' ? 'destructive' : undefined}
          disabled={isSaving || !password || (doing.what === 'create' && !name.trim())}
        >
          {isSaving ? <Loader2 className="w-4 h-4 me-1 animate-spin" /> : null}
          {doing.what === 'create' ? tSecurity('app_passwords.create') : doing.what === 'remove' ? tCommon('delete') : t('show')}
        </Button>
        <Button type="button" variant="ghost" size="sm" onClick={() => open(null)}>{tSecurity('app_passwords.cancel')}</Button>
      </div>
    </form>
  );

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <SectionTitle icon={Password} title={tSecurity('app_passwords.title')}><TermInfo id="app_password" /></SectionTitle>
        <Button variant="outline" size="sm" onClick={() => open(doing?.what === 'create' ? null : { what: 'create' })}>
          <Plus className="w-3 h-3 me-1" />
          {tSecurity('app_passwords.new')}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">{tSecurity('app_passwords.description')}</p>
      <p className="text-xs text-muted-foreground">{t('each_time')}</p>

      {secret && <CreatedSecret secret={secret} warning={tSecurity('app_passwords.copy_now_warning')} onDone={() => setSecret(null)} />}
      {doing && doing.what !== 'remove' && form}

      {listed ? (
        appPasswords.length > 0 ? (
          <div className="space-y-1">
            {appPasswords.map((entry) => (
              <div key={entry.id} className="space-y-1">
                <CredentialRow
                  entry={entry}
                  onRemove={() => open({ what: 'remove', id: entry.id, name: entry.description || entry.id })}
                  isSaving={isSaving}
                  deleteLabel={tCommon('delete')}
                />
                {doing?.what === 'remove' && doing.id === entry.id && form}
              </div>
            ))}
          </div>
        ) : (
          <p className="text-xs text-muted-foreground italic">{tSecurity('app_passwords.none')}</p>
        )
      ) : doing?.what !== 'list' && (
        <Button variant="outline" size="sm" onClick={() => open({ what: 'list' })}>{t('show')}</Button>
      )}
    </div>
  );
}
