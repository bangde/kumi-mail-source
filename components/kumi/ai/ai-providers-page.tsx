'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAdminNavText } from '@/components/admin/admin-nav-text';
import { ConfigNote } from '@/components/admin/config-items';
import { EmptyState } from '@/components/admin/empty-state';
import { useAdminFeedback } from '@/components/admin/feedback';
import { AdminPageHeader } from '@/components/admin/page-header';
import { AdminSaveBar } from '@/components/admin/save-bar';
import { AdminBodySkeleton } from '@/components/boot-skeleton/admin-skeleton';
import { SettingItem, SettingsSection, ToggleSwitch } from '@/components/settings/settings-section';
import { Button } from '@/components/ui/button';
import { apiFetch } from '@/lib/browser-navigation';
import type { ProviderId } from '@/lib/kumi/assistant/catalog';
import type { Agreed, AiSettings } from '@/lib/kumi/assistant/settings';
import { useAdminUnsavedChanges } from '@/stores/admin-unsaved-store';
import { CheckUser, Companies } from './companies';
import { Compare } from './compare';
import { countryName } from './countries';
import { CompanyCountries } from './country-picker';
import { ProviderCard } from './provider-card';
import { NumberField } from './number-field';
import { money, type AiView } from './types';

/** One call to the page's route; a refusal becomes an Error with the server's sentence. */
async function call<T>(method: 'GET' | 'PUT' | 'POST', body?: unknown): Promise<T> {
  const response = await apiFetch('/api/admin/kumi-ai', {
    method,
    ...(body === undefined ? {} : { headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }),
  });
  const data = await response.json().catch(() => null) as (T & { error?: string }) | null;
  if (response.status === 401) throw new Error('Your admin sign-in has run out, so nothing was saved or tested. Reload the page and sign in again.');
  if (!response.ok || !data) throw new Error(data?.error ?? 'The server did not answer.');
  return data;
}
const ask = <T,>(body: Record<string, unknown>) => call<T>('POST', body);

export function AiProvidersPage() {
  const nav = useAdminNavText();
  const feedback = useAdminFeedback();
  const [view, setView] = useState<AiView | null>(null);
  const [draft, setDraft] = useState<AiSettings | null>(null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setFailed(false);
    try {
      setView(await call<AiView>('GET'));
    } catch {
      setFailed(true);
    }
  }, []);
  useEffect(() => { void load(); }, [load]);

  const dirty = view !== null && draft !== null && JSON.stringify(draft) !== JSON.stringify(view.settings);
  useAdminUnsavedChanges('ai-providers', dirty);

  const header = <AdminPageHeader title={nav.page('ai-providers')} description={nav.description('ai-providers')} />;
  if (!view) {
    return (
      <div>
        {header}
        {failed
          ? <EmptyState title="Could not load the AI providers" action={<Button type="button" size="sm" onClick={() => void load()}>Retry</Button>} />
          : <AdminBodySkeleton status="Loading" />}
      </div>
    );
  }

  const settings = draft ?? view.settings;
  const change = (part: Partial<AiSettings>) => setDraft({ ...settings, ...part });
  const save = async () => {
    setSaving(true);
    try {
      setView(await call<AiView>('PUT', settings));
      setDraft(null);
      feedback({ type: 'success', text: 'AI providers saved.' });
    } catch (error) {
      feedback({ type: 'error', text: error instanceof Error ? error.message : 'Not saved.' });
    } finally {
      setSaving(false);
    }
  };
  /** Keys are saved on their own, at once; edits elsewhere on the page stay. */
  const onKey = async (id: ProviderId, key: string | null) => {
    setView(await ask<AiView>(key === null ? { action: 'delete-key', provider: id } : { action: 'set-key', provider: id, key }));
    feedback({ type: 'success', text: key === null ? 'Key removed.' : 'Key saved.' });
    return true;
  };
  /** A client's yes is noted at once too, in the page's edits as well. */
  const onYes = async (client: string, agreed: Agreed | null) => {
    const saved = await ask<AiView>({ action: 'client-yes', client, agreed });
    const yes = saved.settings.companies.find((c) => c.client === client)?.agreed;
    setView(saved);
    setDraft((now) => now && { ...now, companies: now.companies.map(({ agreed: before, ...c }) => ({ ...c, ...(c.client === client ? yes && { agreed: yes } : before && { agreed: before }) })) });
  };
  const move = (id: ProviderId, by: -1 | 1) => {
    const order = [...settings.order];
    const at = order.indexOf(id);
    [order[at], order[at + by]] = [order[at + by], order[at]];
    change({ order });
  };
  const makeMain = (id: ProviderId) => {
    change({
      order: [id, ...settings.order.filter((other) => other !== id)],
      providers: { ...settings.providers, [id]: { ...settings.providers[id], inUse: true } },
    });
    feedback({ type: 'success', text: 'Put first. Save to use it.' });
  };
  /** A test counts as a request, so the counters are read again after it. Edits stay. */
  const askAndCount = async <T,>(body: Record<string, unknown>): Promise<T> => {
    try {
      return await ask<T>(body);
    } finally {
      if (body.action === 'try') void call<AiView>('GET').then(({ usage }) => setView((now) => (now ? { ...now, usage } : now)), () => {});
    }
  };
  // Without a key it is skipped, so it is neither the main one nor a backup.
  const used = settings.order.filter((id) => settings.providers[id].inUse && view.keys[id].ready);

  return (
    <div>
      {header}
      <div className="space-y-10">
        <SettingsSection id="switch" title={nav.section('ai-providers', 'switch')}>
          <SettingItem
            label="Janet, the AI helper, for users"
            description={view.lockedOff
              ? 'Locked off on the server for now, so no email goes to an AI. You can still test and compare here. (The lock is KUMI_ASSISTANT_AI in the server\'s settings.)'
              : `Off means she reads nothing and her card says that she is not switched on; you can still test and compare here.`}
          >
            <ToggleSwitch checked={settings.on && !view.lockedOff} disabled={view.lockedOff} onChange={(on) => change({ on })} />
          </SettingItem>
          <SettingItem
            label="Open to clients"
            description="For the clients that Client setup sends here, each with its own plan. Switch it on only once the Privacy page names the AI provider and the notice to clients has run out. Each person still turns her on themselves."
          >
            <ToggleSwitch checked={settings.clientsOn} ariaLabel="Open to clients" onChange={(clientsOn) => change({ clientsOn })} />
          </SettingItem>
          <CompanyCountries legend="No Janet for clients registered in, run from or mostly owned from" name="clients without Janet" value={settings.closedCountries} onChange={(closedCountries) => change({ closedCountries })} />
          <SettingItem label="Requests a day for each mailbox" description={`In a client's free months, and for everybody else. Never more than ${view.userLimit}, the most the server allows.`}>
            <div className="flex flex-wrap items-center gap-3 text-sm">
              <label className="inline-flex items-center gap-2">Free months <NumberField label="Free months: requests a day" value={settings.limits.free} onChange={(free) => change({ limits: { ...settings.limits, free } })} /></label>
              <label className="inline-flex items-center gap-2">Paying <NumberField label="Paying: requests a day" value={settings.limits.paid} onChange={(paid) => change({ limits: { ...settings.limits, paid } })} /></label>
            </div>
          </SettingItem>
          <SettingItem
            label="Monthly cap for all free clients together"
            description={`US dollars, at list price. At the cap Janet stops for clients in their free months until the 1st (UTC); paying clients keep her. ${view.freeSpent === null ? 'The amount used this month can\'t be read, so she is stopped for them now.' : `Used this month: ${money(view.freeSpent)}.`}`}
          >
            <span className="inline-flex items-center gap-2 text-sm">$ <NumberField label="Monthly cap for free clients in US dollars" value={settings.freeBudget} onChange={(freeBudget) => change({ freeBudget })} /></span>
          </SettingItem>
          {settings.clientsOn && settings.providers['gemini-cloud'].inUse && !view.keys['gemini-cloud'].account && (
            <ConfigNote tone="warning">Clients can&apos;t use Gemini on Google Cloud yet: it needs Google&apos;s server sign-in, not an API key. Choose the key file under Gemini on Google Cloud below.</ConfigNote>
          )}
          {view.noThirdParty && <ConfigNote tone="warning">This server is set to contact no outside services, so only a local model on your own network works.</ConfigNote>}
          {view.readOnly && <ConfigNote tone="warning">The server&apos;s settings are read-only, so nothing can be saved here.</ConfigNote>}
        </SettingsSection>

        <SettingsSection
          id="providers"
          title={nav.section('ai-providers', 'providers')}
          description="The switch decides whether users' email may go to a provider. The first one that is on answers. If it is down, refuses the key or reaches its limit, the same email goes to the next one."
        >
          <div className="space-y-3">
            {settings.order.map((id, i) => (
              <ProviderCard
                key={id}
                id={id}
                place={used.includes(id) ? used.indexOf(id) + 1 : null}
                value={settings.providers[id]}
                view={view}
                first={i === 0}
                last={i === settings.order.length - 1}
                dirty={dirty}
                onChange={(value) => change({ providers: { ...settings.providers, [id]: { ...settings.providers[id], ...value } } })}
                onMove={(by) => move(id, by)}
                onKey={onKey}
                ask={askAndCount}
              />
            ))}
          </div>
        </SettingsSection>

        <SettingsSection
          id="compare"
          title={nav.section('ai-providers', 'compare')}
          description="Send the same email to several providers and see their answers, speed and cost side by side."
        >
          <Compare view={view} order={settings.order} dirty={dirty} ask={askAndCount} onMain={makeMain} />
        </SettingsSection>

        <SettingsSection
          id="companies"
          title={nav.section('ai-providers', 'companies')}
          description="Which providers each company may use. If two name the same mailbox, the ones added here count before clients, and the one added first before the others. A provider whose rules leave out one of the company's countries is skipped, even when it is ticked."
        >
          <Companies settings={settings} onChange={change} onYes={onYes} readOnly={view.readOnly} />
        </SettingsSection>

        <SettingsSection id="location" title={nav.section('ai-providers', 'location')}>
          <SettingItem
            label="Also check where the user is"
            description={`Skips providers that may not be used in the user's current country, so the next allowed one answers. It needs Cloudflare in front of the app. ${view.country ? `Cloudflare puts you in ${countryName(view.country)}.` : 'No location reached the server for you, so with this on only a local model would answer you.'}`}
          >
            <ToggleSwitch checked={settings.checkLocation} onChange={(checkLocation) => change({ checkLocation })} />
          </SettingItem>
        </SettingsSection>

        <SettingsSection id="check" title={nav.section('ai-providers', 'check')} description="See which provider a mailbox gets, and why not the others.">
          <CheckUser ask={ask} dirty={dirty} location={settings.checkLocation} />
        </SettingsSection>
      </div>
      <AdminSaveBar dirty={dirty} saving={saving} onSave={() => void save()} onDiscard={() => setDraft(null)} />
    </div>
  );
}
