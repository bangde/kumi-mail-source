'use client';

import { useState } from 'react';
import { Plus, Trash2 } from '@/components/icons';
import { Badge } from '@/components/admin/badge';
import { ConfigNote, inputClass, noteClass } from '@/components/admin/config-items';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/cn';
import { PROVIDERS, type ProviderId } from '@/lib/kumi/assistant/catalog';
import type { AiSettings, CompanyRule } from '@/lib/kumi/assistant/settings';
import { COUNTRIES, countryName } from './countries';
import { CompanyCountries } from './country-picker';
import { ListInput } from './list-input';
import { WHY } from './types';

type Rule = Pick<CompanyRule, 'countries' | 'allowed'>;

function RuleFields({ name, rule, settings, onChange }: { name: string; rule: Rule; settings: AiSettings; onChange: (rule: Partial<Rule>) => void }) {
  return (
    <>
      <CompanyCountries name={name || 'this company'} value={rule.countries} onChange={(countries) => onChange({ countries })} />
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
    </>
  );
}

/** Which company may use which provider. */
export function Companies({ settings, onChange }: { settings: AiSettings; onChange: (settings: Partial<AiSettings>) => void }) {
  const { companies, everyoneElse } = settings;
  const change = (i: number, rule: Partial<CompanyRule>) => onChange({ companies: companies.map((c, at) => (at === i ? { ...c, ...rule } : c)) });
  return (
    <div className="space-y-4">
      {companies.map((company, i) => (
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
        </div>
      ))}
      <Button type="button" variant="outline" size="sm" className="gap-2" onClick={() => onChange({ companies: [...companies, { name: '', mailboxes: [], countries: [], allowed: [] }] })}>
        <Plus className="h-4 w-4" />Add a company
      </Button>
      <div className="space-y-3 rounded-lg border border-border p-4">
        <p className="font-medium text-foreground">Everyone else</p>
        <RuleFields name="Everyone else" rule={everyoneElse} settings={settings} onChange={(rule) => onChange({ everyoneElse: { ...everyoneElse, ...rule } })} />
        {everyoneElse.countries.length === 0 && (
          <ConfigNote tone="warning">No country is set here, so nobody checks a provider&apos;s country rules for these mailboxes. Enter the countries of your own company.</ConfigNote>
        )}
      </div>
    </div>
  );
}

interface UserCheck { company: string | null; on: boolean; order: ProviderId[]; refused: Partial<Record<ProviderId, string>> }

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
          </p>
          <ul className="space-y-1 text-xs text-muted-foreground">
            {(Object.entries(found.refused) as [ProviderId, string][]).filter(([, why]) => why !== 'not_in_use').map(([id, why]) => <li key={id}>{PROVIDERS[id].name}: {WHY[why]}</li>)}
          </ul>
        </div>
      )}
    </div>
  );
}
