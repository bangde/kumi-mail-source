import { apiFetch } from '@/lib/browser-navigation';
import { getActiveAccountSlotHeaders } from '@/lib/auth/active-account-slot';
import { IS_LITE } from '@/lib/lite';
import type { ManagementCapability } from '@/lib/stalwart/management-capability';
import type { JmapInvocation } from '@/lib/stalwart/jmap-api';

export const STALWART_JMAP_USING = ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'];

export interface StalwartJmapError extends Error {
  status: number;
  methodError?: { type: string; description?: string };
}

function buildError(message: string, status: number, methodError?: StalwartJmapError['methodError']): StalwartJmapError {
  const err = new Error(message) as StalwartJmapError;
  err.status = status;
  if (methodError) err.methodError = methodError;
  return err;
}

export interface StalwartJmapOptions {
  /**
   * Cookie slot whose stored credentials the passthrough should use.
   * Defaults to the active account's slot; pass it explicitly when calling
   * on behalf of an account that is not (yet) active, e.g. during a
   * background multi-account restore.
   */
  slot?: number;
  /** Account capability detected by the caller. Supply its captured cookie slot alongside it. */
  management?: { accountId: string; capability: ManagementCapability };
}

/**
 * Send a JMAP request to Stalwart via the server-side passthrough.
 * The passthrough injects the stored basic-auth header so credentials
 * stay in an httpOnly cookie.
 */
export async function stalwartJmap(
  methodCalls: JmapInvocation[],
  options: StalwartJmapOptions = {},
): Promise<JmapInvocation[]> {
  if (IS_LITE) {
    // The static build has no server to hold the credentials; behave exactly
    // like a deployment with the passthrough switched off (#904).
    throw buildError('Stalwart management passthrough is not available in the static build', 404);
  }
  if (options.management && (
    typeof options.slot !== 'number' ||
    methodCalls.some(([, args]) => args.accountId !== options.management!.accountId)
  )) {
    throw buildError('Account management requests must use the captured account and cookie slot', 400);
  }
  const slotHeaders = typeof options.slot === 'number'
    ? { 'X-JMAP-Cookie-Slot': String(options.slot) }
    : getActiveAccountSlotHeaders();
  const response = await apiFetch('/api/account/stalwart/jmap', {
    method: 'POST',
    headers: { ...slotHeaders, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      using: options.management
        ? ['urn:ietf:params:jmap:core', options.management.capability]
        : STALWART_JMAP_USING,
      methodCalls,
    }),
  });

  if (!response.ok) {
    let message = `HTTP ${response.status}`;
    try {
      const body = await response.json();
      if (body?.error) message = body.error;
    } catch { /* ignore */ }
    throw buildError(message, response.status);
  }

  const data = await response.json();
  const responses = (data.methodResponses ?? []) as JmapInvocation[];

  const first = responses[0];
  if (first && first[0] === 'error') {
    const result = first[1] as { type?: string; description?: string };
    throw buildError(result.description || result.type || 'JMAP error', 200, {
      type: result.type || 'unknown',
      description: result.description,
    });
  }

  return responses;
}

/** The account on screen and what the user just typed; the server refuses when the slot holds another account by now. */
export interface TypedSignIn {
  slot: number;
  accountId: string;
  serverUrl: string;
  username: string;
  password: string;
  code: string;
}

/** Rejects with the mail server's own reason (`detail`), or else the answer's error code. */
async function postTypedCode(url: string, { slot, ...signIn }: TypedSignIn, change: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  if (IS_LITE) throw buildError('Not available in the static build', 404);
  const response = await apiFetch(url, {
    method: 'POST',
    headers: { 'X-JMAP-Cookie-Slot': String(slot), 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...change, ...signIn }),
  });
  const answer = await response.json().catch(() => null) as (Record<string, unknown> & { error?: string; detail?: string }) | null;
  if (!response.ok) throw buildError(answer?.detail || answer?.error || `HTTP ${response.status}`, response.status);
  return answer ?? {};
}

/** Turn two-step sign-in off, for a session the mail server doesn't let change it. */
export async function turnOffTwoStepWithCode(signIn: TypedSignIn): Promise<void> {
  await postTypedCode('/api/account/stalwart/turn-off-two-step', signIn);
}

export type ChangeWithCode =
  | { change: 'password'; newPassword: string }
  | { change: 'list-app-passwords' }
  | { change: 'create-app-password'; description: string }
  | { change: 'remove-app-password'; id: string };

/** The same for the password and the app passwords. `appPasswords` is null when they could not be listed after the change. */
export async function changeWithCode(signIn: TypedSignIn, change: ChangeWithCode): Promise<{
  created?: { id: string; secret: string };
  appPasswords?: Array<Record<string, unknown>> | null;
}> {
  return postTypedCode('/api/account/stalwart/with-code', signIn, change);
}

export function requireResult<T = Record<string, unknown>>(
  responses: JmapInvocation[],
  expectedMethod: string,
): T {
  const match = responses.find(r => r[0] === expectedMethod);
  if (!match) {
    throw buildError(`Expected method ${expectedMethod} in response`, 200);
  }
  return match[1] as T;
}
