'use client';

// What Janet (kumi/plugins/kumi-assistant) is to the open account, asked once
// per account. The app needs it outside her own panel: where there is nothing
// for the person to see or choose, her panel, its button and her row on
// Add-ons don't show at all, and Settings has the switch.

import { useEffect } from 'react';
import { create } from 'zustand';
import { apiFetch } from '@/lib/browser-navigation';
import { IS_LITE } from '@/lib/lite';
import type { JanetStatus } from '@/lib/kumi/assistant/config';
import { useAuthStore } from '@/stores/auth-store';

export const JANET_PLUGIN_ID = 'kumi-assistant';

interface JanetStore {
  /** The account the answer is for. */
  account: string | null;
  /** null: not known (yet). */
  status: JanetStatus | null;
}
export const useJanetStore = create<JanetStore>(() => ({ account: null, status: null }));

type Action = { action: 'status' | 'turn-off' } | { action: 'turn-on'; to: string[]; adult: true };

/** The same request as her panel makes (lib/plugin-sandbox/host-api-network.ts), for the open account. */
async function ask(body: Action): Promise<JanetStatus> {
  // Janet's route is on the server, which the static Lite build doesn't have.
  if (IS_LITE) throw new Error('Not in Lite');
  const { client } = useAuthStore.getState();
  if (!client) throw new Error('Not signed in');
  const res = await apiFetch('/api/kumi-assistant', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: client.getAuthHeader(), 'X-JMAP-Username': client.getUsername() },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(`Janet: ${res.status}`);
  return await res.json() as JanetStatus;
}

const isFor = (account: string) => useJanetStore.getState().account === account;

function load(account: string) {
  useJanetStore.setState({ account, status: null });
  ask({ action: 'status' }).then(
    (status) => { if (isFor(account)) useJanetStore.setState({ status }); },
    // Unanswered: asked again by the next view that needs it.
    () => { if (isFor(account)) useJanetStore.setState({ account: null }); },
  );
}

/** Turns Janet on or off for the open account; the switch's words say that on confirms 18 or over. Throws when the server didn't take it. */
export async function switchJanet(on: boolean): Promise<JanetStatus> {
  const { account, status } = useJanetStore.getState();
  const next = await ask(on ? { action: 'turn-on', to: status?.to ?? [], adult: true } : { action: 'turn-off' });
  if (account && isFor(account)) useJanetStore.setState({ status: next });
  return next;
}

/** `wanted`: only a view with something of Janet's on it asks. `fresh`: ask again, she may have been turned on in her panel. */
export function useJanetStatus(wanted: boolean, fresh = false): JanetStatus | null {
  const account = useAuthStore((s) => (!IS_LITE && wanted && s.client ? s.activeAccountId ?? s.client.getUsername() : null));
  const status = useJanetStore((s) => (s.account === account ? s.status : null));
  useEffect(() => {
    if (account && !isFor(account)) load(account);
  }, [account]);
  useEffect(() => {
    if (!fresh || !account) return;
    ask({ action: 'status' }).then((now) => { if (isFor(account)) useJanetStore.setState({ status: now }); }, () => {});
  }, [fresh, account]);
  return status;
}

/** Whether her panel has something to show: her buttons, the welcome, Twenty's card, or the admin's note. */
export const janetPanelShows = (status: JanetStatus | null): boolean =>
  status !== null && (status.ai === 'ready' || status.ai === 'ask' || status.twenty !== 'off' || Boolean(status.adminUrl));

/** Whether the person has a say: the admin allows Janet for the mailbox. */
export const janetIsOffered = (status: JanetStatus | null): boolean =>
  status !== null && (status.ai === 'ready' || status.ai === 'ask' || status.ai === 'declined');

/** Whether Settings leaves her out of the installed plugins: nothing of hers for this mailbox, no choice either. */
export function useJanetHidden(plugins: readonly { id: string }[]): boolean {
  const installed = plugins.some((p) => p.id === JANET_PLUGIN_ID);
  const status = useJanetStatus(installed);
  return installed && !janetPanelShows(status) && !janetIsOffered(status);
}
