// @vitest-environment node
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { generateKeyPairSync } from 'node:crypto';
import { NextRequest } from 'next/server';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';

vi.mock('@/lib/admin/audit', () => ({ auditLog: vi.fn() }));
const { PUT } = await import('../clients/route');
const { defaultSettings, parseSettings, readSettings, saveAgreed, saveKey, saveSettings } = await import('@/lib/kumi/assistant/settings');
const { providersFor, refusal } = await import('@/lib/kumi/assistant/router');

const TOKEN = 't'.repeat(40);
const HERE = { country: null, noThirdParty: false };
const acme = { client: 'm12', name: 'Acme Ltd', domains: ['Acme.com'], countries: ['TH'], janet: true, freeUntil: '2027-03-31', dailyLimit: null, agreed: { by: 'Ann, ann@acme.com', on: '2026-12-30' } };
let dir: string;
async function put(body: unknown, headers: Record<string, string> = { authorization: `Bearer ${TOKEN}` }) {
  const res = await PUT(new NextRequest('http://kumi-mail:3000/api/kumi-assistant/clients', { method: 'PUT', body: JSON.stringify(body), headers }));
  return { status: res.status, data: await res.json() };
}
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'kumi-clients-'));
  vi.stubEnv('ADMIN_CONFIG_DIR', dir);
  vi.stubEnv('ADMIN_STATE_DIR', path.join(dir, 'state'));
  vi.stubEnv('SESSION_SECRET', 'test-secret-that-is-long-enough-for-sealing');
  vi.stubEnv('KUMI_CLIENTS_TOKEN', TOKEN);
});
afterEach(() => { vi.unstubAllEnvs(); rmSync(dir, { recursive: true, force: true }); });

/** Gemini on Google Cloud in use, with an API key or the server sign-in. */
async function gemini(key: string, clientsOn = true) {
  const settings = await readSettings();
  settings.providers['gemini-cloud'].inUse = true;
  await saveSettings({ ...settings, clientsOn });
  return saveKey('gemini-cloud', key);
}
const keyFile = () => JSON.stringify({
  type: 'service_account', project_id: 'kumi-test-1', private_key_id: 'abcdef123456', client_email: 'janet@kumi-test-1.iam.gserviceaccount.com',
  private_key: generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey.export({ type: 'pkcs8', format: 'pem' }),
}, null, 2);

it('is closed without its token, with a wrong or short one, and from outside', async () => {
  expect((await put(acme, {})).status).toBe(401);
  expect((await put(acme, { authorization: `Bearer ${TOKEN}x` })).status).toBe(401);
  expect((await put(acme, { authorization: `Bearer ${TOKEN}`, 'cf-ray': '1' })).status).toBe(404);
  vi.stubEnv('KUMI_CLIENTS_TOKEN', 'short');
  expect((await put(acme, { authorization: 'Bearer short' })).status).toBe(404);
  vi.stubEnv('KUMI_CLIENTS_TOKEN', '');
  expect((await put(acme, { authorization: 'Bearer ' })).status).toBe(404);
  expect((await readSettings()).companies).toEqual([]);
});

it('checks what it is given', async () => {
  for (const wrong of [{ client: '' }, { name: ' ' }, { domains: [] }, { domains: ['*'] }, { domains: ['acme.com, *@x.com'] }, { countries: 'HK' }, { janet: 'yes' }, { freeUntil: '2027-02-31' }, { dailyLimit: 1.5 }, { agreed: true }, { agreed: { by: ' ', on: '2026-12-30' } }, { agreed: { by: 'Ann', on: 'today' } }]) {
    expect((await put({ ...acme, ...wrong })).status, JSON.stringify(wrong)).toBe(400);
  }
  expect((await put({ ...acme, countries: ['Hong Kong'] })).status).toBe(409);
});

it('keeps one entry for a client, and refuses a domain that another has', async () => {
  expect(await put(acme)).toEqual({ status: 200, data: { ok: true, open: false } });
  await put({ ...acme, name: 'Acme', freeUntil: null });
  const { companies } = await readSettings();
  expect(companies).toEqual([{ client: 'm12', name: 'Acme', mailboxes: ['*@acme.com'], countries: ['TH'], allowed: ['gemini-cloud'], on: true, agreed: acme.agreed }]);
  expect((await put({ ...acme, client: 'm13' })).status).toBe(409);
});

it('needs the business\'s own yes, which the admin can note too', async () => {
  const { agreed, ...plan } = acme;
  await put(plan);
  await gemini(keyFile());
  const why = async () => refusal(await readSettings(), 'gemini-cloud', 'ann@acme.com', HERE);
  expect(await why()).toBe('no_yes');
  await saveAgreed('m12', agreed);
  expect(await why()).toBeNull();
  // A plan sent again without a word about it doesn't lose the yes.
  await put(plan);
  expect(await why()).toBeNull();
  // An admin page opened before can't bring a yes back that was taken back.
  const page = await readSettings();
  await put({ ...plan, agreed: null });
  await saveSettings(page);
  expect(await why()).toBe('no_yes');
  await expect(saveAgreed('gone', agreed)).rejects.toThrow();
});

it('is closed to clients from Hong Kong and the EU, until the admin changes the list', async () => {
  await gemini(keyFile());
  const why = async () => refusal(await readSettings(), 'gemini-cloud', 'ann@acme.com', HERE);
  for (const countries of [['HK'], ['TH', 'HK'], ['DE']]) {
    await put({ ...acme, countries });
    expect(await why(), countries.join()).toBe('client_country');
  }
  await saveSettings({ ...await readSettings(), closedCountries: ['HK'] });
  expect(await why()).toBeNull();
});

it('gives Janet only with everything in place: open to clients, on the plan, a country, the server sign-in', async () => {
  await put(acme);
  const why = async () => refusal(await readSettings(), 'gemini-cloud', 'ann@acme.com', HERE);
  await gemini('an-api-key-for-tests', false);
  expect(await why()).toBe('clients_closed');
  await gemini('an-api-key-for-tests');
  expect(await why()).toBe('test_key');
  await gemini(keyFile());
  expect(await why()).toBeNull();
  await put({ ...acme, countries: [] });
  expect(await why()).toBe('no_country');
  await put({ ...acme, countries: ['CN'] });
  expect(await why()).toBe('company_country');
  await put({ ...acme, janet: false });
  expect(await why()).toBe('company_off');
});

it('never sends a Hong Kong client to a provider whose rules leave Hong Kong out', async () => {
  await put({ ...acme, countries: ['HK'] });
  await gemini(keyFile());
  const settings = await readSettings();
  settings.closedCountries = [];
  settings.providers.claude.inUse = settings.providers.openai.inUse = true;
  settings.companies[0].allowed = ['claude', 'openai', 'gemini', 'gemini-cloud'];
  await saveSettings(settings);
  await saveKey('claude', 'sk-test-000000000');
  await saveKey('openai', 'sk-test-000000000');
  expect(providersFor(await readSettings(), 'ann@acme.com', HERE)).toEqual(['gemini-cloud']);
});

it('survives the admin page: a client that came in meanwhile stays, and a page can\'t change a plan', async () => {
  const page = await readSettings();
  await put(acme);
  await saveSettings(page);
  expect((await readSettings()).companies).toHaveLength(1);
  const open = await readSettings();
  await put({ ...acme, janet: false });
  open.companies[0].allowed = [];
  await saveSettings(open);
  expect((await readSettings()).companies[0]).toMatchObject({ on: false, allowed: [] });
  // And the wizard doesn't give back what the admin took away.
  await put(acme);
  expect((await readSettings()).companies[0]).toMatchObject({ on: true, allowed: [] });
});

it('reads settings saved before clients existed, closed to them', () => {
  const { clientsOn: _c, closedCountries: _cc, limits: _l, freeBudget: _f, ...old } = defaultSettings();
  expect(parseSettings(old)).toMatchObject({ clientsOn: false, closedCountries: expect.arrayContaining(['HK', 'DE']), limits: { free: 10, paid: 30 }, freeBudget: 20 });
});
