'use client';

import { useState } from 'react';
import { useTranslations } from 'next-intl';
import { Check, Copy } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import { cn } from '@/lib/cn';
import { makePassword, passwordStrength } from '@/lib/password-strength';

const STEPS = { weak: 1, medium: 2, strong: 3 } as const;
const COLOURS = { weak: 'bg-destructive', medium: 'bg-warning', strong: 'bg-success' } as const;

/** How strong a new password is: a bar in three steps, and the same in words. The field points at `id`. */
export function PasswordStrengthBar({ id, password, own }: { id: string; password: string; own?: readonly string[] }) {
  const t = useTranslations('kumi_password');
  const strength = passwordStrength(password, own);
  return (
    <div className="mt-2 space-y-1">
      <div className="grid grid-cols-3 gap-1.5" aria-hidden="true" data-strength={strength ?? ''}>
        {[1, 2, 3].map((step) => (
          <span key={step} className={cn('h-1.5 rounded-full', strength && step <= STEPS[strength] ? COLOURS[strength] : 'bg-muted')} />
        ))}
      </div>
      <p id={id} role="status" className="text-xs text-muted-foreground">{t(strength ?? 'hint')}</p>
    </div>
  );
}

/**
 * Makes a strong password and hands it to `onMake`, which fills the fields.
 * It stays here with a Copy button for as long as `password` is still that one.
 */
export function MakePassword({ password, onMake }: { password: string; onMake: (password: string) => void }) {
  const t = useTranslations('kumi_password');
  const [made, setMade] = useState('');
  const { copied, copy, reset } = useCopyToClipboard();
  const make = () => {
    const next = makePassword();
    reset();
    setMade(next);
    onMake(next);
  };
  return (
    <div className="flex flex-col items-start gap-3">
      <Button type="button" variant="outline" size="sm" onClick={make}>{t('make')}</Button>
      {made && made === password && (
        <div className="w-full p-3 bg-muted rounded-md space-y-2">
          <p className="text-xs font-medium text-foreground">{t('save_now')}</p>
          <div className="flex items-center gap-2">
            <code dir="ltr" className="text-sm bg-background px-2 py-1 rounded border border-border flex-1 min-w-0 font-mono break-all">{made}</code>
            <Button type="button" variant="outline" size="sm" onClick={() => void copy(made)}>
              {copied ? <Check className="w-3 h-3 me-1" /> : <Copy className="w-3 h-3 me-1" />}
              {copied ? t('copied') : t('copy')}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t('keep')}</p>
        </div>
      )}
    </div>
  );
}
