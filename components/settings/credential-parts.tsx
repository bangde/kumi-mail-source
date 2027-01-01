'use client';

import { useFormatter, useTranslations } from 'next-intl';
import { Check, Copy, Trash2 } from '@/components/icons';
import { Button } from '@/components/ui/button';
import { IconButton } from '@/components/ui/icon-button';
import { useCopyToClipboard } from '@/hooks/use-copy-to-clipboard';
import type { AppPasswordInfo } from '@/stores/account-security-store';

/** A new app password or API key, shown this once. */
export function CreatedSecret({ secret, warning, onDone }: { secret: string; warning: string; onDone: () => void }) {
  const t = useTranslations('settings.security');
  const { copied, copy } = useCopyToClipboard();
  return (
    <div className="p-3 bg-muted rounded-md space-y-2">
      <p className="text-xs text-muted-foreground">{warning}</p>
      <div className="flex items-center gap-2">
        <code className="text-xs bg-background px-2 py-1 rounded border border-border flex-1 font-mono break-all">
          {secret}
        </code>
        <Button variant="outline" size="sm" onClick={() => void copy(secret)}>
          {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
        </Button>
      </div>
      <Button variant="ghost" size="sm" onClick={onDone}>
        {t('app_passwords.done')}
      </Button>
    </div>
  );
}

/** One app password or API key with its delete button. */
export function CredentialRow({ entry, onRemove, isSaving, deleteLabel }: { entry: AppPasswordInfo; onRemove: (id: string) => void; isSaving: boolean; deleteLabel: string }) {
  const tPush = useTranslations('settings.notifications.push');
  const format = useFormatter();
  return (
    <div className="flex items-start justify-between py-2 px-3 bg-muted/50 rounded-md gap-2">
      <div className="flex flex-col min-w-0 flex-1">
        <span className="text-sm text-foreground truncate">{entry.description || entry.id}</span>
        {entry.createdAt && (
          <span className="text-xs text-muted-foreground">
            {format.dateTime(new Date(entry.createdAt), { dateStyle: 'medium' })}
            {entry.expiresAt ? ` · ${tPush('device_expires', { date: format.dateTime(new Date(entry.expiresAt), { dateStyle: 'medium' }) })}` : ''}
          </span>
        )}
        {entry.allowedIps.length > 0 && (
          <div className="flex flex-wrap gap-1 mt-1">
            {entry.allowedIps.map((ip) => (
              <span
                key={ip}
                className="text-3xs font-mono bg-background border border-border rounded px-1.5 py-0.5 text-muted-foreground"
              >
                {ip}
              </span>
            ))}
          </div>
        )}
      </div>
      <IconButton
        label={deleteLabel}
        onClick={() => onRemove(entry.id)}
        disabled={isSaving}
        className="text-destructive hover:text-destructive shrink-0"
      >
        <Trash2 />
      </IconButton>
    </div>
  );
}
