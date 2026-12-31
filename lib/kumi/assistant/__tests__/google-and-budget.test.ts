// @vitest-environment node
import { createVerify, generateKeyPairSync } from 'node:crypto';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { planOf } from '../config';
import { freeSpent, hold, likelyUsage, priceFor, settle } from '../free-budget';
import { accessToken, readServiceAccount } from '../google-sign-in';
import { AiError } from '../provider';
import { askInOrder, askOne, cloudBase, keyState, makeProvider } from '../router';
import { deleteKey, readSettings, saveKey, saveSettings } from '../settings';

const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const file = (more: object = {}) => JSON.stringify({
  type: 'service_account', project_id: 'kumi-test-1', private_key_id: `k${Math.random()}`, client_email: 'janet@kumi-test-1.iam.gserviceaccount.com',
  private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }), token_uri: 'https://evil.test/token', ...more,
}, null, 2);
const thread = { subject: 'Hi', messages: [{ from: 'a', to: 'b', date: '', text: 'Hello' }] };
const answer = { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: 'Short' }] } }], usageMetadata: { promptTokenCount: 1000, candidatesTokenCount: 100 } };
const signal = new AbortController().signal;
const fetchFn = vi.fn<typeof fetch>();
let dir: string;
let modelStatus: number;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'kumi-google-'));
  vi.stubEnv('ADMIN_CONFIG_DIR', dir);
  vi.stubEnv('ADMIN_STATE_DIR', path.join(dir, 'state'));
  vi.stubEnv('SESSION_SECRET', 'test-secret-that-is-long-enough-for-sealing');
  modelStatus = 200;
  let n = 0;
  fetchFn.mockReset().mockImplementation(async (url) => (String(url).includes('oauth2')
    ? Response.json({ access_token: `token-${++n}`, expires_in: 3600 })
    : Response.json(modelStatus === 200 ? answer : { error: { message: 'no' } }, { status: modelStatus })));
  vi.stubGlobal('fetch', fetchFn);
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); rmSync(dir, { recursive: true, force: true }); });

describe('Google\'s server sign-in', () => {
  it('signs for Google alone, whatever address the file names, and sends the token to the project', async () => {
    const settings = await saveKey('gemini-cloud', file());
    settings.providers['gemini-cloud'].location = 'asia-southeast1';
    expect(await makeProvider(settings, 'gemini-cloud').summarise(thread)).toBe('Short');
    const [[tokenUrl, tokenInit], [url, init]] = fetchFn.mock.calls;
    expect(tokenUrl).toBe('https://oauth2.googleapis.com/token');
    const { assertion } = JSON.parse(String(tokenInit!.body));
    const [head, claims, signature] = assertion.split('.');
    expect(createVerify('sha256').update(`${head}.${claims}`).verify(publicKey, signature, 'base64url')).toBe(true);
    expect(JSON.parse(Buffer.from(claims, 'base64url').toString())).toMatchObject({ iss: 'janet@kumi-test-1.iam.gserviceaccount.com', aud: 'https://oauth2.googleapis.com/token' });
    expect(url).toBe('https://asia-southeast1-aiplatform.googleapis.com/v1/projects/kumi-test-1/locations/asia-southeast1/publishers/google/models/gemini-3.8-flash:generateContent');
    expect(init!.headers).toMatchObject({ authorization: 'Bearer token-1' });
    expect(init!.headers).not.toHaveProperty('x-goog-api-key');
  });
  it('uses a token again, and gets a new one after Google refused it', async () => {
    const settings = await saveKey('gemini-cloud', file());
    const provider = makeProvider(settings, 'gemini-cloud');
    await provider.summarise(thread);
    await provider.summarise(thread);
    const tokensAsked = () => fetchFn.mock.calls.filter(([url]) => String(url).includes('oauth2')).length;
    expect(tokensAsked()).toBe(1);
    modelStatus = 401;
    await expect(provider.summarise(thread)).rejects.toMatchObject({ code: 'sign_in' });
    modelStatus = 200;
    await provider.summarise(thread);
    expect(tokensAsked()).toBe(2);
  });
  it('says when Google refuses the key file', async () => {
    fetchFn.mockImplementation(async () => Response.json({ error: 'invalid_grant', error_description: 'Invalid JWT Signature.' }, { status: 400 }));
    await expect(accessToken(readServiceAccount(file())!)).rejects.toMatchObject({ code: 'sign_in', detail: 'Google sign-in, HTTP 400: Invalid JWT Signature.' });
  });
  it('keeps the file sealed, names only its account, and refuses anything else', async () => {
    const saved = await saveKey('gemini-cloud', file());
    expect(saved.keys['gemini-cloud']).toMatchObject({ account: 'janet@kumi-test-1.iam.gserviceaccount.com' });
    expect(JSON.stringify(saved)).not.toContain('PRIVATE');
    expect(keyState(await readSettings(), 'gemini-cloud')).toBe('saved');
    expect((await readSettings()).keys['gemini-cloud']?.account).toBeDefined();
    for (const bad of ['{', file({ type: 'authorized_user' }), file({ project_id: '../x' }), file({ client_email: 'a@evil.test' }), file({ private_key: 'x' })]) {
      expect(() => saveKey('gemini-cloud', bad)).toThrow(/key file/);
    }
    expect((await saveKey('gemini-cloud', 'plain-api-key-0000')).keys['gemini-cloud']?.account).toBeUndefined();
    await deleteKey('gemini-cloud');
  });
  it('knows Google\'s addresses, and no location can lead elsewhere', async () => {
    expect(cloudBase('p-12345', 'global')).toBe('https://aiplatform.googleapis.com/v1/projects/p-12345/locations/global/publishers/google');
    expect(cloudBase('p-12345', 'eu')).toMatch(/^https:\/\/aiplatform\.eu\.rep\.googleapis\.com\//);
    const settings = await readSettings();
    for (const location of ['evil.test/', 'x@evil', 'asia southeast1']) {
      const { parseSettings } = await import('../settings');
      expect(() => parseSettings({ ...settings, providers: { ...settings.providers, 'gemini-cloud': { location } } }), location).toThrow(/location/);
    }
  });
});

describe('the cap for free clients', () => {
  const free = (budget: number) => ({ budget, likely: { inputTokens: 1000, outputTokens: 2000 } });
  it('holds the likely price and keeps the real one', async () => {
    const settings = await saveKey('openai', 'sk-test-0000000000');
    const { model } = settings.providers.openai;
    await askOne(settings, 'openai', async (_p, options) => { options.onUsage!({ inputTokens: 1000, outputTokens: 100 }); return 1; }, signal, undefined, free(1));
    expect(await freeSpent()).toBeCloseTo(priceFor('openai', model, { inputTokens: 1000, outputTokens: 100 }), 8);
  });
  it('costs nothing when turned away, and the likely price when cut off', async () => {
    const settings = await saveKey('openai', 'sk-test-0000000000');
    const fail = (code: AiError['code']) => askOne(settings, 'openai', async () => { throw new AiError(code, 'x'); }, signal, undefined, free(1)).catch(() => {});
    await fail('busy');
    await fail('sign_in');
    expect(await freeSpent()).toBe(0);
    await fail('failed');
    expect(await freeSpent()).toBeCloseTo(priceFor('openai', settings.providers.openai.model, free(1).likely), 8);
  });
  it('is not passed by many requests at once', async () => {
    const held = await Promise.all(Array.from({ length: 20 }, () => hold(1, 0.3)));
    expect(held.filter(Boolean)).toHaveLength(3);
    await settle(held.find(Boolean)!, 0.1);
    expect(await freeSpent()).toBeCloseTo(0.7);
  });
  it('still lets a free model on the own network answer', async () => {
    const settings = await saveKey('openai', 'sk-test-0000000000');
    Object.assign(settings.providers.local, { baseUrl: 'http://192.168.1.20:1/v1', model: 'm' });
    expect(await askInOrder(settings, ['openai', 'local'], async (p) => p.name, signal, 5000, free(0))).toEqual({ value: 'local', provider: 'local' });
  });
  it('gives nothing back when its file is damaged', async () => {
    mkdirSync(path.join(dir, 'state'), { recursive: true });
    writeFileSync(path.join(dir, 'state', 'kumi-ai-free.json'), '{ broken');
    await expect(hold(100, 0.01)).rejects.toThrow();
  });
  it('never prices an unknown model at nothing', () => {
    expect(priceFor('gemini-cloud', 'gemini-new', { inputTokens: 1000, outputTokens: 1000 })).toBeGreaterThan(0);
    expect(likelyUsage(thread).inputTokens).toBeGreaterThan(1000);
  });
});

it('ends the free months at midnight in Bangkok', async () => {
  const settings = await readSettings();
  settings.companies = [{ name: 'A', mailboxes: ['*@a.test'], countries: ['TH'], allowed: [], freeUntil: '2027-03-31' }];
  const { keys } = settings;
  const saved = { ...await saveSettings(settings), keys };
  expect(planOf(saved, 'x@a.test', new Date('2027-03-31T16:59:00Z'))).toEqual({ free: true, limit: 10 });
  expect(planOf(saved, 'x@a.test', new Date('2027-03-31T17:01:00Z'))).toEqual({ free: false, limit: 30 });
});
