// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const log = vi.hoisted(() => vi.fn());
vi.mock('@/lib/logger', () => ({ logger: { warn: log, error: log, info: log, debug: log } }));
vi.mock('@/lib/admin/config-manager', () => ({
  configManager: { ensureLoaded: async () => {}, get: (_key: string, fallback: unknown) => fallback },
}));
const getStalwartCredentials = vi.hoisted(() => vi.fn());
vi.mock('@/lib/stalwart/credentials', () => ({ getStalwartCredentials }));

import { POST } from '@/app/api/account/stalwart/with-code/route';

// Answers as Stalwart 1.3.1 gave them.
const MAIL = 'https://mail.example.org';
const USER = 'alice@example.org';
type Args = Record<string, unknown>;
let calls: Array<{ path: string; auth: string | null; body: string }>;
let signIn: unknown;
let refused: string[];
let passwordAnswer: unknown;
let listFails: boolean;

function jmap(method: string, args: Args): unknown {
  if (method === 'x:AccountPassword/set') return passwordAnswer;
  if (method === 'x:AppPassword/query') return listFails ? null : { ids: ['b'] };
  if (method === 'x:AppPassword/get') return { list: [{ id: 'b', description: 'Phone', secret: '****' }] };
  if (args.destroy) return { destroyed: args.destroy };
  const body = (args.create as { new: { permissions?: { permissions: Args } } }).new;
  const missing = refused.filter((name) => !body.permissions?.permissions[name]);
  if (!missing.length) return { created: { new: { id: 'b', secret: 'app_x' } } };
  const more = missing.length > 5 ? ` and ${missing.length - 5} more` : '';
  return { notCreated: { new: { type: 'forbidden', description: `You are not authorized to grant permissions: ${missing.slice(0, 5).join(', ')}${more}` } } };
}

beforeEach(() => {
  calls = [];
  signIn = null;
  refused = [];
  listFails = false;
  passwordAnswer = { updated: { singleton: null } };
  log.mockClear();
  getStalwartCredentials.mockResolvedValue({
    serverUrl: MAIL, authHeader: 'Bearer session', username: USER, accountName: USER, slot: 0, trusted: true,
  });
  vi.stubGlobal('fetch', vi.fn(async (input: unknown, init?: RequestInit) => {
    const path = String(input).slice(MAIL.length);
    const body = String(init?.body ?? '');
    calls.push({ path, auth: new Headers(init?.headers).get('authorization'), body });
    switch (path) {
      case '/auth/register': return Response.json({ client_id: 'one-off' }, { status: 201 });
      case '/api/auth': {
        if (signIn) return Response.json(signIn);
        const query = new URLSearchParams(JSON.parse(body).query);
        return Response.json({ type: 'authenticated', location: `${query.get('redirect_uri')}?code=c&state=${query.get('state')}` });
      }
      case '/auth/token': return Response.json({ access_token: 'one-off-at', refresh_token: 'one-off-rt', expires_in: 3600 });
      case '/jmap/': {
        const [[method, args]] = JSON.parse(body).methodCalls;
        const result = jmap(method, args);
        return Response.json({ methodResponses: [result ? [method, result, '0'] : ['error', { type: 'serverFail' }, '0']] });
      }
      case '/auth/revoke': return new Response(null, { status: 200 });
      default: return new Response(null, { status: 404 });
    }
  }));
});
afterEach(() => { vi.unstubAllGlobals(); });

const post = (body: Args) => POST(new NextRequest('https://webmail.example.org/api/account/stalwart/with-code', {
  method: 'POST',
  headers: { origin: 'https://webmail.example.org', host: 'webmail.example.org', 'sec-fetch-site': 'same-origin', 'content-type': 'application/json' },
  body: JSON.stringify({ accountId: 'a1', serverUrl: MAIL, username: USER, password: 'typed-pw', code: '123456', ...body }),
}));
const jmapCalls = () => calls.filter((call) => call.path === '/jmap/');
const scope = () => JSON.parse(calls.find((call) => call.path === '/auth/register')!.body).scope as string;
const NEW_PASSWORD = { change: 'password', newPassword: 'fresh-pw' };

describe('changing the sign-in settings with the typed password and code', () => {
  it('changes the password without touching two-step sign-in, and revokes the sign-in', async () => {
    const response = await post(NEW_PASSWORD);
    expect(response.status).toBe(200);
    expect(scope()).toBe('urn:stalwart:oauth:scope:security');
    expect(jmapCalls().map((call) => call.auth)).toEqual(['Bearer one-off-at']);
    expect(JSON.parse(jmapCalls()[0].body).methodCalls).toEqual([['x:AccountPassword/set', {
      accountId: 'a1', update: { singleton: { currentSecret: 'typed-pw', secret: 'fresh-pw', 'otpAuth/otpCode': '123456' } },
    }, '0']]);
    expect(calls.at(-1)!.path).toBe('/auth/revoke');
    expect(response.headers.get('set-cookie')).toBeNull();
    expect(await response.text()).not.toContain('one-off');
  });

  it("passes on why the mail server refused a password, and logs none of it", async () => {
    passwordAnswer = { notUpdated: { singleton: { type: 'invalidProperties', description: 'Password is too weak: fresh-pw' } } };
    const response = await post(NEW_PASSWORD);
    expect(response.status).toBe(422);
    expect(await response.json()).toEqual({ error: 'not_changed', detail: 'Password is too weak: fresh-pw' });
    expect(calls.at(-1)!.path).toBe('/auth/revoke');
    expect(JSON.stringify(log.mock.calls)).not.toMatch(/fresh-pw|typed-pw|123456/);
  });

  it('makes an app password for the mail and not the settings, however many permissions are refused', async () => {
    refused = Array.from({ length: 62 }, (_, i) => `sysThing${i}`);
    const response = await post({ change: 'create-app-password', description: ' Phone ' });
    expect(await response.json()).toMatchObject({ created: { id: 'b', secret: 'app_x' }, appPasswords: [{ id: 'b', description: 'Phone' }] });
    expect(scope()).toMatch(/scope:security .*scope:mail/);
  });

  it('still hands over the new app password when the list fails', async () => {
    listFails = true;
    expect(await (await post({ change: 'create-app-password', description: 'Phone' })).json())
      .toMatchObject({ created: { secret: 'app_x' }, appPasswords: null });
  });

  it('lists and removes', async () => {
    expect(await (await post({ change: 'list-app-passwords' })).json()).toMatchObject({ appPasswords: [{ id: 'b' }] });
    calls = [];
    expect((await post({ change: 'remove-app-password', id: 'b' })).status).toBe(200);
    expect(JSON.parse(jmapCalls()[0].body).methodCalls[0][1]).toEqual({ accountId: 'a1', destroy: ['b'] });
  });

  it.each([
    ['a wrong password or code', { type: 'failure' }, 'invalid_credentials'],
    ['no code while the server wants one', { type: 'mfaRequired' }, 'totp_required'],
  ])('changes nothing with %s', async (_name, answer, error) => {
    signIn = answer;
    const response = await post(NEW_PASSWORD);
    expect(response.status).toBe(401);
    expect(await response.json()).toEqual({ error });
    expect(jmapCalls()).toEqual([]);
  });

  it.each([
    ['another account in the slot by now', { ...NEW_PASSWORD, username: 'bob@example.org' }, 409],
    ['no password', { ...NEW_PASSWORD, password: '' }, 400],
    ['an unknown change', { change: 'everything' }, 400],
  ])('asks the mail server nothing with %s', async (_name, body, status) => {
    expect((await post(body)).status).toBe(status);
    expect(calls).toEqual([]);
  });
});
