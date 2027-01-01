import { NextRequest, NextResponse } from 'next/server';
import { logger } from '@/lib/logger';
import type { JmapInvocation } from '@/lib/stalwart/jmap-api';
import { CredentialRefusedError, createCredentialWithin, type CredentialSetResult } from '@/lib/stalwart/app-password-grant';
import { changeWithTypedCode, type TypedCodeChange, type TypedCodeContext } from '@/app/api/account/stalwart/typed-code';
import { noStore } from '@/lib/api/no-store';

/**
 * Stalwart names up to five permissions per refusal. An ordinary mailbox has
 * 45 beyond its own mail, contacts, calendars and files (1.3.1), an
 * administrator 477 (97 rounds, 0.1 s).
 */
const MAX_GRANT_ROUNDS = 200;

class RefusedError extends Error {}

/** One method's answer; throws with the server's words when it refused the call. */
function resultOf<T>({ answers }: { answers: JmapInvocation[] }, method: string): T {
  const result = answers.find(([name]) => name === method)?.[1];
  if (result) return result as T;
  const error = answers.find(([name]) => name === 'error')?.[1] as { description?: string } | undefined;
  throw new RefusedError(error?.description ?? '');
}

async function listAppPasswords({ accountId, send }: TypedCodeContext): Promise<unknown[]> {
  const { ids } = resultOf<{ ids?: string[] }>(await send([['x:AppPassword/query', { accountId }, '0']]), 'x:AppPassword/query');
  if (!ids?.length) return [];
  const { list } = resultOf<{ list?: unknown[] }>(await send([['x:AppPassword/get', { accountId, ids }, '0']]), 'x:AppPassword/get');
  return list ?? [];
}

async function changePassword({ accountId, password, code, send }: TypedCodeContext, newPassword: string) {
  const result = resultOf<{
    updated?: Record<string, unknown> | null;
    notUpdated?: Record<string, { type?: string; description?: string }> | null;
  }>(await send([['x:AccountPassword/set', {
    accountId,
    // `otpAuth/otpCode` alone: a whole `otpAuth` would reset `otpUrl` and switch two-step sign-in off.
    update: { singleton: { currentSecret: password, secret: newPassword, ...(code ? { 'otpAuth/otpCode': code } : {}) } },
  }, '0']]), 'x:AccountPassword/set');
  if (!result.updated || !('singleton' in result.updated)) throw new RefusedError(result.notUpdated?.singleton?.description ?? '');
  return {};
}

async function createAppPassword(context: TypedCodeContext, body: Record<string, unknown>) {
  const { accountId, send } = context;
  const created = await createCredentialWithin(
    async (create) => resultOf<CredentialSetResult>(await send([['x:AppPassword/set', { accountId, create }, '0']]), 'x:AppPassword/set'),
    body,
    { maxRounds: MAX_GRANT_ROUNDS, fallbackError: '' },
  );
  // The password is shown this once, so a list that fails must not lose it.
  return { created, appPasswords: await listAppPasswords(context).catch(() => null) };
}

async function removeAppPassword(context: TypedCodeContext, id: string) {
  const { accountId, send } = context;
  const result = resultOf<{
    destroyed?: string[] | null;
    notDestroyed?: Record<string, { type?: string; description?: string }> | null;
  }>(await send([['x:AppPassword/set', { accountId, destroy: [id] }, '0']]), 'x:AppPassword/set');
  const failed = result.notDestroyed?.[id];
  if (!result.destroyed?.includes(id) && failed?.type !== 'notFound') throw new RefusedError(failed?.description ?? '');
  return { appPasswords: await listAppPasswords(context).catch(() => null) };
}

function work(body: Record<string, unknown>): { dataScopes?: boolean; run: (context: TypedCodeContext) => Promise<object> } | null {
  const given = (key: string) => (typeof body[key] === 'string' ? (body[key] as string) : '');
  switch (body.change) {
    case 'password': {
      const newPassword = given('newPassword');
      return newPassword ? { run: (context) => changePassword(context, newPassword) } : null;
    }
    case 'list-app-passwords':
      return { run: async (context) => ({ appPasswords: await listAppPasswords(context) }) };
    case 'create-app-password': {
      const description = given('description').trim();
      // It may do what the sign-in that makes it may: mail, contacts, calendars and files.
      return description ? { dataScopes: true, run: (context) => createAppPassword(context, { description }) } : null;
    }
    case 'remove-app-password': {
      const id = given('id');
      return id ? { run: (context) => removeAppPassword(context, id) } : null;
    }
    default:
      return null;
  }
}

/**
 * POST /api/account/stalwart/with-code
 *
 * Kumi: what a session with two-step sign-in on can't do itself. Changes the
 * password, or lists, creates and removes app passwords, with the password and
 * code the user just typed (see changeWithTypedCode). `change` names which. A
 * change the mail server refuses answers 422, with its reason in `detail`.
 */
export const POST = noStore(async function POST(request: NextRequest) {
  return changeWithTypedCode(request, 'Changing the sign-in settings with a code', (body): TypedCodeChange | null => {
    const planned = work(body);
    return planned && {
      dataScopes: planned.dataScopes,
      run: async (context) => {
        try {
          return NextResponse.json({ ok: true, ...(await planned.run(context)) });
        } catch (error) {
          if (!(error instanceof RefusedError || error instanceof CredentialRefusedError)) throw error;
          // Which change only: the reason can repeat what was sent.
          logger.warn('The mail server refused a change made with a code', { change: body.change });
          return NextResponse.json({ error: 'not_changed', ...(error.message ? { detail: error.message } : {}) }, { status: 422 });
        }
      },
    };
  }, { codeRequired: false });
});
