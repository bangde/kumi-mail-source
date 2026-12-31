'use client';

import { useState } from 'react';
import { Plus, Trash2 } from '@/components/icons';
import { Badge } from '@/components/admin/badge';
import { ConfigNote, inputClass, noteClass } from '@/components/admin/config-items';
import { Button } from '@/components/ui/button';
import { DateField } from '@/components/ui/date-field';
import { cn } from '@/lib/cn';
import { PROVIDERS, type ProviderId } from '@/lib/kumi/assistant/catalog';
import type { Agreed, AiSettings, CompanyRule } from '@/lib/kumi/assistant/settings';
import { COUNTRIES, countryName } from './countries';
import { CompanyCountries } from './country-picker';
import { ListInput } from './list-input';
import { NumberField } from './number-field';
import { WHY } from './types';

type Rule = Pick<CompanyRule, 'countries' | 'allowed'>;

function MayUse({ rule, settings, onChange }: { rule: Rule; settings: AiSettings; onChange: (rule: Partial<Rule>) => void }) {
  return (
    <fieldset className="space-y-1">
      <legend className="text-sm text-foreground">May use</legend>
      <div className="flex flex-wrap gap-x-4 gap-y-2">
        {settings.order.map((id) => {
          const { countries } = settings.providers[id];
          const barred = rule.countries.filter((code) => !countries.includes('*') && !countries.includes(code));
          return (
            <label key={id} className={cn('inline-flex items-center gap-2 text-sm', barred.length > 0 ? 'text-muted-foreground' : 'text-foreground')}>
              <input
                type="checkbox"
                checked={rule.allowed.includes(id)}
                onChange={(e) => onChange({ allowed: e.target.checked ? [...rule.allowed, id] : rule.allowed.filter((a) => a !== id) })}
              />
              {PROVIDERS[id].name}
              {barred.length > 0 && <Badge tone="warning" className="whitespace-normal">Not for {barred.map(countryName).join(', ')}</Badge>}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

type OnYes = (client: string, agreed: Agreed | null) => Promise<void>;

/** The business's own yes to Janet: noted by the sign-up, or here when it came by email. */
function ClientYes({ company, onYes, readOnly }: { company: CompanyRule; onYes: OnYes; readOnly: boolean }) {
  const [by, setBy] = useState('');
  const [on, setOn] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const note = async (agreed: Agreed | null) => {
    setBusy(true);
    setError('');
    try {
      await onYes(company.client!, agreed);
      setBy('');
      setOn('');
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : WHY.failed);
    } finally {
      setBusy(false);
    }
  };
  return (
    <div className="space-y-2 text-sm">
      {company.agreed ? (
        <p className="flex flex-wrap items-center gap-2 text-foreground">
          Said yes to Janet: {company.agreed.by}, {company.agreed.on}
          <Button type="button" size="sm" variant="ghost" disabled={busy || readOnly} onClick={() => void note(null)}>Take back</Button>
        </p>
      ) : (
        <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); void note({ by, on }); }}>
          <p className="text-foreground">No Janet until the business says yes to her. If its yes came by email, note it here.</p>
          <div className="flex flex-wrap items-center gap-2">
            <input value={by} onChange={(e) => setBy(e.target.value)} aria-label={`${company.name}: who said yes`} placeholder="Name and email address" maxLength={200} className={cn(inputClass, 'w-full sm:w-64')} />
            <DateField aria-label={`${company.name}: the day of the yes`} value={on} onChange={setOn} />
            <Button type="submit" size="sm" variant="outline" disabled={busy || readOnly || !by.trim() || !on}>Note the yes</Button>
          </div>
        </form>
      )}
      {error && <p className="text-destructive">{error}</p>}
    </div>
  );
}

/** A client from Kumi wizard: its plan is changed there. */
function Client({ company, settings, onChange, onYes, readOnly }: { company: CompanyRule; settings: AiSettings; onChange: (rule: Partial<CompanyRule>) => void; onYes: OnYes; readOnly: boolean }) {
  const closed = company.countries.filter((code) => settings.closedCountries.includes(code));
  const { limits } = settings;
  const plan = company.on === false
    ? 'No Janet on this plan'
    : company.freeUntil
      ? `Free until ${company.freeUntil}: ${company.dailyLimit ?? limits.free} requests a day, then ${company.dailyLimit ?? limits.paid}`
      : `Paying: ${company.dailyLimit ?? limits.paid} requests a day`;
  return (
    <div data-testid="ai-client" className="space-y-3 rounded-lg border border-border p-4">
      <div>
        <p className="flex flex-wrap items-center gap-2 font-medium text-foreground">{company.name}<Badge tone="muted">From Client setup</Badge></p>
        <p className={noteClass}>
          {company.mailboxes.join(', ')} · {plan} · {company.countries.length > 0 ? company.countries.map(countryName).join(', ') : 'No country, so no Janet'}
        </p>
      </div>
      {company.on !== false && closed.length > 0 && <ConfigNote tone="warning">Closed for now: clients from {closed.map(countryName).join(', ')} don&apos;t get Janet.</ConfigNote>}
      {company.on !== false && <ClientYes company={company} onYes={onYes} readOnly={readOnly} />}
      {company.on !== false && <MayUse rule={company} settings={settings} onChange={onChange} />}
    </div>
  );
}

function RuleFields({ name, rule, settings, onChange }: { name: string; rule: Rule; settings: AiSettings; onChange: (rule: Partial<Rule>) => void }) {
  return (
    <>
      <CompanyCountries name={name || 'this company'} value={rule.countries} onChange={(countries) => onChange({ countries })} />
      <MayUse rule={rule} settings={settings} onChange={onChange} />
    </>
  );
}

/** Which company may use which provider. */
export function Companies({ settings, onChange, onYes, readOnly }: { settings: AiSettings; onChange: (settings: Partial<AiSettings>) => void; onYes: OnYes; readOnly: boolean }) {
  const { companies, everyoneElse } = settings;
  const change = (i: number, rule: Partial<CompanyRule>) => onChange({ companies: companies.map((c, at) => (at === i ? { ...c, ...rule } : c)) });
  return (
    <div className="space-y-4">
      {companies.map((company, i) => (company.client ? <Client key={company.client} company={company} settings={settings} onChange={(rule) => change(i, rule)} onYes={onYes} readOnly={readOnly} /> : (
        // By position: names can repeat while they are typed.
        <div key={i} data-testid="ai-company" className="space-y-3 rounded-lg border border-border p-4">
          <div className="flex items-center gap-2">
            <input value={company.name} onChange={(e) => change(i, { name: e.target.value })} aria-label="Company name" placeholder="Company name" maxLength={100} className={cn(inputClass, 'min-w-0 flex-1 font-medium')} />
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${company.name || 'this company'}`} onClick={() => onChange({ companies: companies.filter((_, at) => at !== i) })}><Trash2 /></Button>
          </div>
          <label className="block space-y-1 text-sm">
            <span className="text-foreground">Mailboxes</span>
            <ListInput value={company.mailboxes} onChange={(mailboxes) => change(i, { mailboxes })} ariaLabel={`${company.name}: mailboxes`} placeholder="*@acme.com, ann@other.com" className="w-full" />
          </label>
          <RuleFields name={company.name} rule={company} settings={settings} onChange={(rule) => change(i, rule)} />
          <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
            <div className="inline-flex items-center gap-2">
              Last free day
              <DateField aria-label={`${company.name}: last free day`} value={company.freeUntil ?? ''} onChange={(day) => change(i, { freeUntil: day || undefined })} />
            </div>
            <label className="inline-flex items-center gap-2">
              Requests a day
              <NumberField label={`${company.name}: requests a day`} value={company.dailyLimit} empty="usual" onChange={(dailyLimit) => change(i, { dailyLimit })} onEmpty={() => change(i, { dailyLimit: undefined })} />
            </label>
          </div>
        </div>
      )))}
      <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => onChange({ companies: [...companies, { name: '', mailboxes: [], countries: [], allowed: [] }] })}>
        <Plus className="h-4 w-4" />Add a company
      </Button>
      <div className="space-y-3 rounded-lg border border-border p-4">
        <p className="font-medium text-foreground">Everyone else</p>
        <RuleFields name="Everyone else" rule={everyoneElse} settings={settings} onChange={(rule) => onChange({ everyoneElse: { ...everyoneElse, ...rule } })} />
        {everyoneElse.allowed.some((id) => id !== 'local') && (
          <ConfigNote tone="warning">Janet is open to every mailbox that no company above names, new ones too.</ConfigNote>
        )}
        {everyoneElse.countries.length === 0 && (
          <ConfigNote tone="warning">No country is set here, so nobody checks a provider&apos;s country rules for these mailboxes. Enter the countries of your own company.</ConfigNote>
        )}
      </div>
    </div>
  );
}

interface UserCheck { company: string | null; free: boolean; limit: number; on: boolean; order: ProviderId[]; refused: Partial<Record<ProviderId, string>> }

/** Which provider a mailbox gets, and why not the others. */
export function CheckUser({ ask, dirty, location }: { ask: (body: Record<string, unknown>) => Promise<UserCheck>; dirty: boolean; location: boolean }) {
  const [user, setUser] = useState('');
  const [country, setCountry] = useState('');
  const [found, setFound] = useState<UserCheck | null>(null);
  const [error, setError] = useState('');
  const check = async () => {
    setError('');
    try {
      setFound(await ask({ action: 'check-user', user, country }));
    } catch (failure) {
      setFound(null);
      setError(failure instanceof Error ? failure.message : WHY.failed);
    }
  };
  return (
    <div className="space-y-3">
      <form className="flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void check(); }}>
        <input type="email" value={user} onChange={(e) => { setUser(e.target.value); setFound(null); }} aria-label="Mailbox" placeholder="ann@acme.com" className={cn(inputClass, 'w-full sm:w-64')} />
        {location && (
          <select value={country} onChange={(e) => { setCountry(e.target.value); setFound(null); }} aria-label="Country the user is in" className={cn(inputClass, 'w-full sm:w-56')}>
            <option value="">Country the user is in</option>
            {COUNTRIES.map((code) => <option key={code} value={code}>{countryName(code)}</option>)}
          </select>
        )}
        <Button type="submit" size="sm" variant="outline" disabled={!user.trim() || dirty}>Check</Button>
        {dirty && <span className={noteClass}>Save your changes first.</span>}
      </form>
      {error && <p className="text-sm text-destructive">{error}</p>}
      {found && !dirty && (
        <div role="status" className="space-y-2 text-sm">
          <p className="text-foreground">
            {found.company ?? 'Everyone else'}:{' '}
            {found.order.length > 0 ? found.order.map((id) => PROVIDERS[id].name).join(', then ') : 'no provider, so no AI card'}
            {!found.on && ' (once the AI is switched on)'}
            {found.order.length > 0 && `. ${found.limit} requests a day${found.free ? ', in its free months' : ''}.`}
          </p>
          <ul className="space-y-1 text-xs text-muted-foreground">
            {(Object.entries(found.refused) as [ProviderId, string][]).filter(([, why]) => why !== 'not_in_use').map(([id, why]) => <li key={id}>{PROVIDERS[id].name}: {WHY[why]}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
