import { NextRequest, NextResponse } from 'next/server';
import { rejectCrossOriginRequest } from '@/lib/security/same-origin';
import { rejectNonJsonBody } from '@/app/api/auth/json-request';
import { configManager } from '@/lib/admin/config-manager';
import { getStalwartCredentials } from '@/lib/stalwart/credentials';
import { isSlotAccount } from '@/lib/stalwart/slot-account';
import { postJmapToServer } from '@/lib/stalwart/server-jmap';
import type { JmapInvocation } from '@/lib/stalwart/jmap-api';
import { stalwartSecurityLogin } from '@/lib/auth/stalwart-password-login';
import { passwordSignInDisabled } from '@/lib/auth/password-sign-in';
import { checkExtraAccountSignIn } from '@/lib/auth/extra-account';
import { loginClientAddress } from '@/lib/auth/client-address';
import { LOGIN_BUDGET_RETRY_AFTER_SECONDS, reserveLoginAttempt } from '@/lib/auth/verify-budget';
import { isStoreUnavailable, storeUnavailableResponse } from '@/lib/auth/store-unavailable';
import { OAUTH_ANSWER_MAX_BYTES, readJsonCapped } from '@/lib/security/capped-body';
import { internalServerError, invalidJsonBody, jsonError, notAuthenticated } from '@/lib/api/responses';
import { readJsonBody } from '@/lib/api/json-body';

const text = (value: unknown): string => (typeof value === 'string' ? value : '');

export interface TypedCodeContext {
  accountId: string;
  password: string;
  /** Empty when none was typed: the mail server says so when it wants one. */
  code: string;
  /** The JMAP answers and the HTTP status; no answers when the server refused the request. */
  send: (methodCalls: JmapInvocation[]) => Promise<{ status: number; answers: JmapInvocation[] }>;
}

export interface TypedCodeChange {
  /** Scopes of the sign-in, on top of the one for the security settings. */
  dataScopes?: boolean;
  run: (context: TypedCodeContext) => Promise<NextResponse>;
}

/**
 * Changes how the account of the cookie slot signs in, with the password and
 * code the user just typed. The session can't do it itself: once two-step
 * sign-in is on, Stalwart refuses a password session (402), and the tokens of a
 * sign-in with a code have no right to the account settings. Stalwart takes a
 * code only at its login endpoint, so this signs in there once, makes the
 * change and revokes that sign-in. Nothing of it is stored, and it goes to the
 * slot's own mail server only.
 *
 * `plan` reads the change out of the body, null when it names none.
 */
export async function changeWithTypedCode(
  request: NextRequest,
  name: string,
  plan: (body: Record<string, unknown>) => TypedCodeChange | null,
  { codeRequired }: { codeRequired: boolean },
): Promise<NextResponse> {
  // CSRF gate, as for the JMAP passthrough.
  const crossOrigin = rejectCrossOriginRequest(request);
  if (crossOrigin) return crossOrigin;
  const notJson = rejectNonJsonBody(request);
  if (notJson) return notJson;
  try {
    await configManager.ensureLoaded();
    if (!configManager.get<boolean>('stalwartFeaturesEnabled', true)
      || !configManager.get<boolean>('stalwartJmapPassthroughEnabled', true)) {
      return jsonError('Not found', 404);
    }
    if (passwordSignInDisabled()) return jsonError('password_login_disabled', 403);

    const creds = await getStalwartCredentials(request);
    if (!creds) return notAuthenticated();

    const body = await readJsonBody(request) as Record<string, unknown> | null;
    if (!body || typeof body !== 'object') return invalidJsonBody();
    const accountId = text(body.accountId);
    const password = text(body.password);
    const code = text(body.code).trim();
    const change = plan(body);
    if (!accountId || !password || (codeRequired && !code) || !change) return jsonError('Missing required parameters', 400);
    if (!isSlotAccount(creds, { serverUrl: text(body.serverUrl), username: text(body.username) })) return jsonError('slot_of_other_account', 409);

    const extraAccount = await checkExtraAccountSignIn(request, creds.serverUrl, creds.accountName, { withGrant: true });
    if (!extraAccount.ok) return extraAccount.response;

    // Wrong passwords count against this server's address upstream, as at the sign-in.
    const clientIp = loginClientAddress(request, creds.serverUrl);
    const refund = await reserveLoginAttempt(clientIp);
    if (!refund) {
      return NextResponse.json(
        { error: 'too_many_attempts' },
        { status: 429, headers: { 'Retry-After': String(LOGIN_BUDGET_RETRY_AFTER_SECONDS) } },
      );
    }
    const login = await stalwartSecurityLogin({
      serverUrl: creds.serverUrl,
      username: creds.accountName,
      password,
      totp: code || undefined,
      trusted: creds.trusted,
      clientIp,
      extraHeaders: extraAccount.headers,
    }, { dataScopes: change.dataScopes });
    if (login.ok || login.error !== 'invalid_credentials') await refund();
    if (!login.ok) {
      return login.error === 'invalid_credentials' || login.error === 'totp_required'
        ? jsonError(login.error, 401)
        : jsonError('login_failed', 502);
    }

    try {
      return await change.run({
        accountId,
        password,
        code,
        send: async (methodCalls) => {
          const response = await postJmapToServer(creds.serverUrl, `Bearer ${login.accessToken}`, JSON.stringify({
            using: ['urn:ietf:params:jmap:core', 'urn:stalwart:jmap'],
            methodCalls,
          }), { trusted: creds.trusted, clientIp });
          const answer = response.ok
            ? await readJsonCapped<{ methodResponses?: JmapInvocation[] }>(response, OAUTH_ANSWER_MAX_BYTES)
            : null;
          return { status: response.status, answers: answer?.methodResponses ?? [] };
        },
      });
    } finally {
      await login.revoke();
    }
  } catch (error) {
    if (isStoreUnavailable(error)) return storeUnavailableResponse();
    return internalServerError(`${name} failed`, error);
  }
}
