'use client';

import { useRef, useState } from 'react';
import { ChevronDown, ChevronUp, ExternalLink, Loader2 } from '@/components/icons';
import { Badge } from '@/components/admin/badge';
import { inputClass, noteClass } from '@/components/admin/config-items';
import { docsLinkClass } from '@/components/admin/docs-link';
import { SettingItem, ToggleSwitch } from '@/components/settings/settings-section';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { PROVIDERS, type ProviderId } from '@/lib/kumi/assistant/catalog';
import type { ProviderSettings } from '@/lib/kumi/assistant/settings';
import { ProviderCountries } from './country-picker';
import { ModelField } from './model-field';
import { WHY, money, type AiView, type TryAnswer } from './types';

interface ProviderCardProps {
  id: ProviderId;
  /** 1 for the main provider; null while it isn't used for email or isn't set up. */
  place: number | null;
  value: ProviderSettings;
  view: AiView;
  first: boolean;
  last: boolean;
  /** Unsaved edits: tests run on what is saved. */
  dirty: boolean;
  onChange: (value: Partial<ProviderSettings>) => void;
  onMove: (by: -1 | 1) => void;
  onKey: (id: ProviderId, key: string | null) => Promise<boolean>;
  ask: (body: Record<string, unknown>) => Promise<TryAnswer & { models?: string[] | null }>;
}

const KEY_BADGE = {
  saved: { tone: 'success', text: 'Key saved' },
  server: { tone: 'success', text: 'Key on the server' },
  not_needed: { tone: 'muted', text: 'No key needed' },
  missing: { tone: 'muted', text: 'No key' },
  unreadable: { tone: 'danger', text: 'Enter the key again' },
} as const;

export function ProviderCard({ id, place, value, view, first, last, dirty, onChange, onMove, onKey, ask }: ProviderCardProps) {
  const info = PROVIDERS[id];
  const { state, ready, hint, savedAt, account } = view.keys[id];
  const usage = view.usage[id];
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState<'key' | 'test' | 'models' | null>(null);
  const [models, setModels] = useState<string[]>([]);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const local = id === 'local';

  const run = async (what: 'key' | 'test' | 'models', work: () => Promise<void>) => {
    setBusy(what);
    setNote(null);
    try {
      await work();
    } catch (error) {
      setNote({ ok: false, text: error instanceof Error ? error.message : WHY.failed });
    } finally {
      setBusy(null);
    }
  };
  const explain = (answer: TryAnswer) => [WHY[answer.code ?? 'failed'] ?? WHY.failed, answer.detail].filter(Boolean).join(' ');

  const saveKey = () => run('key', async () => {
    if (await onKey(id, key)) setKey('');
  });
  const saveFile = (file: File) => run('key', async () => {
    if (file.size > 20_000) throw new Error('That is not a key file of a Google service account.');
    await onKey(id, await file.text());
  });
  const removeKey = () => run('key', async () => { await onKey(id, null); });
  const test = () => run('test', async () => {
    const answer = await ask({ action: 'try', provider: id, task: 'summarise', sample: 'supplier' });
    setNote(answer.ok
      ? { ok: true, text: `It works. ${answer.model} answered in ${((answer.ms ?? 0) / 1000).toFixed(1)} s for ${money(answer.cost)}.` }
      : { ok: false, text: explain(answer) });
  });
  const loadModels = () => run('models', async () => {
    const answer = await ask({ action: 'models', provider: id });
    if (!answer.ok) setNote({ ok: false, text: explain(answer) });
    else if (!answer.models) setNote({ ok: true, text: 'This provider has no list. Choose "Type another name" in the Model menu.' });
    else {
      setModels(answer.models);
      setNote({ ok: true, text: `${answer.models.length} ${answer.models.length === 1 ? 'model' : 'models'} found. Open the Model menu to pick one.` });
    }
  });

  return (
    <div data-testid={`ai-provider-${id}`} className="rounded-lg border border-border">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-2 px-4 py-3">
        <div className="flex flex-col">
          <button type="button" disabled={first} onClick={() => onMove(-1)} aria-label={`Move ${info.name} up`} className="rounded p-0.5 text-muted-foreground hover:bg-accent disabled:opacity-30">
            <ChevronUp className="h-4 w-4" />
          </button>
          <button type="button" disabled={last} onClick={() => onMove(1)} aria-label={`Move ${info.name} down`} className="rounded p-0.5 text-muted-foreground hover:bg-accent disabled:opacity-30">
            <ChevronDown className="h-4 w-4" />
          </button>
        </div>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="min-w-0 flex-1 text-start">
          <span className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-foreground">{info.name}</span>
            {place === 1 && <Badge tone="accent">Main</Badge>}
            {place !== null && place > 1 && <Badge tone="info">Backup {place - 1}</Badge>}
            {value.inUse && !ready && <Badge tone="warning">On, but skipped</Badge>}
            <Badge tone={KEY_BADGE[state].tone}>{account ? 'Server sign-in' : KEY_BADGE[state].text}{hint ? ` ··${hint}` : ''}</Badge>
          </span>
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {value.model || 'No model chosen'} · {usage.today.requests}{value.dailyLimit > 0 ? ` of ${value.dailyLimit}` : ''} {usage.today.requests === 1 && value.dailyLimit === 0 ? 'request' : 'requests'} today · {local ? 'free' : `about ${money(usage.last30.cost)}`} in 30 days
          </span>
        </button>
        <Button type="button" variant="outline" size="xs" onClick={() => setOpen(!open)}>{open ? 'Close' : 'Set up'}</Button>
        <ToggleSwitch checked={value.inUse} ariaLabel={`Use ${info.name} for email`} onChange={(inUse) => onChange({ inUse })} />
      </div>

      {open && (
        <div className="space-y-4 border-t border-border px-4 py-4">
          <p className={noteClass}>
            {info.rules}{' '}
            {info.rulesUrl && <a href={info.rulesUrl} target="_blank" rel="noreferrer" className={cn('inline-flex items-center gap-1', docsLinkClass)}>Their rules <ExternalLink className="h-3 w-3" /></a>}
          </p>

          {local && (
            <SettingItem label="Address" description="Up to and including /v1. Ollama: http://<computer>:11434/v1. Run it on a computer with a strong graphics card, not on the NAS.">
              <input type="url" value={value.baseUrl} onChange={(e) => onChange({ baseUrl: e.target.value })} placeholder="http://192.168.1.20:11434/v1" aria-label="Address" autoComplete="off" spellCheck={false} className={cn(inputClass, 'w-full sm:w-80')} />
            </SettingItem>
          )}

          {!account && (
            <SettingItem
              label={local ? 'Key (only if your server asks for one)' : id === 'gemini-cloud' ? 'API key, for testing' : 'Key'}
              description={state === 'saved'
                ? `Saved ${savedAt ? new Date(savedAt).toLocaleDateString() : ''}${hint ? `, ends in ${hint}` : ''}. Enter a new one to replace it.`
                : state === 'server' ? 'Using the key in the server\'s own settings. A key saved here is used instead.'
                  : state === 'unreadable' ? 'The server\'s session secret has changed, so the saved key can\'t be opened.'
                    : 'Stored encrypted. It is never shown again.'}
            >
              <form className="flex w-full flex-wrap items-center gap-2 sm:w-auto" onSubmit={(e) => { e.preventDefault(); void saveKey(); }}>
                <input type="password" value={key} onChange={(e) => setKey(e.target.value)} aria-label={`${info.name} key`} autoComplete="new-password" spellCheck={false} disabled={view.readOnly} className={cn(inputClass, 'w-full min-w-0 sm:w-64')} />
                <Button type="submit" size="sm" disabled={!key.trim() || busy !== null || view.readOnly}>Save key</Button>
                {(state === 'saved' || state === 'unreadable') && <Button type="button" size="sm" variant="ghost" disabled={busy !== null || view.readOnly} onClick={() => void removeKey()}>Remove</Button>}
              </form>
            </SettingItem>
          )}
          {id === 'gemini-cloud' && (
            <SettingItem
              label="Google server sign-in"
              description={account
                ? `Signed in as ${account}. Choose a new key file to replace it.`
                : 'Needed before clients use Janet, in place of an API key. Choose the JSON key file of a Google service account. It is stored encrypted; delete the file from your computer afterwards.'}
            >
              <div className="flex flex-wrap items-center gap-2">
                <input
                  ref={fileRef}
                  type="file"
                  accept=".json,application/json"
                  aria-label="Google key file"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.target.value = '';
                    if (file) void saveFile(file);
                  }}
                />
                <Button type="button" size="sm" variant={account ? 'outline' : 'default'} disabled={busy !== null || view.readOnly} onClick={() => fileRef.current?.click()}>Choose key file</Button>
                {account && <Button type="button" size="sm" variant="ghost" disabled={busy !== null || view.readOnly} onClick={() => void removeKey()}>Remove</Button>}
              </div>
            </SettingItem>
          )}
          {id === 'gemini-cloud' && account && (
            <SettingItem label="Where Google works on the email" description="eu keeps Google's AI work inside the European Union. global has no fixed place. Outside the EU and the US Google asks for capacity that is reserved and paid for. Test after a change. The Privacy page must say the same.">
              <input value={value.location} onChange={(e) => onChange({ location: e.target.value.trim() })} aria-label="Google Cloud location" autoComplete="off" spellCheck={false} className={cn(inputClass, 'w-full sm:w-48')} />
            </SettingItem>
          )}
          {info.keyUrl && state !== 'saved' && (
            <a href={info.keyUrl} target="_blank" rel="noreferrer" className={cn('inline-flex items-center gap-1 text-xs', docsLinkClass)}>{id === 'gemini-cloud' ? 'Service accounts at Google Cloud' : `Make a key at ${info.company}`} <ExternalLink className="h-3 w-3" /></a>
          )}

          <SettingItem label="Model" description={local ? 'The name your server gives it.' : info.noList ? 'Pick a suggestion, or type another name.' : 'Pick a suggestion, or load every model your key can use.'}>
            <ModelField
              info={info}
              value={value.model}
              loaded={models}
              loading={busy === 'models'}
              blocked={!ready ? (local ? 'Save the address first, then load the list.' : 'Save a key first, then load the list.') : dirty ? 'Save your changes first, then load the list.' : busy !== null && busy !== 'models' ? '' : null}
              onChange={(model) => onChange({ model })}
              onLoad={() => void loadModels()}
            />
          </SettingItem>

          <SettingItem label="Daily limit" description="Requests a day for all users together, your tests included. 0 means no limit. The day starts at 00:00 UTC, which is 7:00 am in Bangkok and 8:00 am in Hong Kong.">
            <input type="number" min={0} max={1000000} value={value.dailyLimit} onFocus={(e) => e.target.select()} onChange={(e) => onChange({ dailyLimit: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} aria-label={`${info.name} daily limit`} className={cn(inputClass, 'w-28')} />
          </SettingItem>

          {!local && (
            <ProviderCountries name={info.name} by={info.company} value={value.countries} suggested={info.countries} onChange={(countries) => onChange({ countries })} />
          )}

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" size="sm" variant="outline" disabled={!ready || dirty || busy !== null} onClick={() => void test()}>
              {busy === 'test' && <Loader2 className="me-2 h-4 w-4 animate-spin" />}Test
            </Button>
            {dirty && ready && <span className={noteClass}>Save your changes first, then test.</span>}
          </div>
          {note && <p role="status" className={cn('text-sm', note.ok ? 'text-emerald-700 dark:text-emerald-400' : 'text-destructive')}>{note.text}</p>}
        </div>
      )}
    </div>
  );
}
