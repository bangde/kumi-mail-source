// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiError, type AiProvider } from '../provider';
import { askInOrder, keyState, providersFor, refusal, refusedHere, requestCountry } from '../router';
import { checkLocalUrl, defaultSettings, deleteKey, parseSettings, readSettings, saveKey, saveSettings, type AiSettings } from '../settings';
import { readUsage, reserve } from '../usage';

const KEY = 'sk-very-secret-key-abcd';
const TH = { country: 'TH', noThirdParty: false };
let dir: string;
beforeEach(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'kumi-ai-'));
  vi.stubEnv('ADMIN_CONFIG_DIR', dir);
  vi.stubEnv('ADMIN_STATE_DIR', path.join(dir, 'state'));
  vi.stubEnv('SESSION_SECRET', 'test-secret-that-is-long-enough-for-sealing');
  vi.stubEnv('ANTHROPIC_API_KEY', 'test');
});
afterEach(() => { vi.unstubAllEnvs(); rmSync(dir, { recursive: true, force: true }); });

/** Claude, OpenAI and DeepSeek in use and ready. */
async function three(change: (settings: AiSettings) => void = () => {}) {
  const settings = defaultSettings();
  settings.providers.openai.inUse = true;
  settings.providers.deepseek.inUse = true;
  change(settings);
  await saveSettings(settings);
  await saveKey('openai', KEY);
  return saveKey('deepseek', KEY);
}

describe('keys', () => {
  it('are sealed on disk, and gone once removed', async () => {
    await saveKey('openai', ` ${KEY}\n`);
    const file = readFileSync(path.join(dir, 'kumi-ai.json'), 'utf8');
    expect(file).not.toContain(KEY);
    expect(JSON.parse(file).keys.openai.hint).toBe('abcd');
    expect(keyState(await readSettings(), 'openai')).toBe('saved');
    await deleteKey('openai');
    expect(keyState(await readSettings(), 'openai')).toBe('missing');
  });
  it('open for no other provider and with no other secret', async () => {
    const stored = await saveKey('openai', KEY);
    expect(keyState({ ...stored, keys: { grok: stored.keys.openai } }, 'grok')).toBe('unreadable');
    vi.stubEnv('SESSION_SECRET', 'another-secret-that-is-long-enough-too');
    expect(keyState(stored, 'openai')).toBe('unreadable');
  });
  it('survive a save of the settings, but a local key does not follow a new address', async () => {
    const at = (baseUrl: string) => { const s = defaultSettings(); s.providers.local.baseUrl = baseUrl; return s; };
    await saveSettings(at('http://10.0.0.2:1234/v1'));
    await saveKey('local', KEY);
    await saveKey('openai', KEY);
    expect((await saveSettings(at('http://10.0.0.2:1234/v1'))).keys.local).toBeDefined();
    const moved = await saveSettings(at('http://10.0.0.9:1234/v1'));
    expect(moved.keys.local).toBeUndefined();
    expect(moved.keys.openai).toBeDefined();
  });
});

describe('settings', () => {
  it('start as before the page: Claude alone, DeepSeek off', async () => {
    const settings = await readSettings();
    expect(settings.order.filter((id) => settings.providers[id].inUse)).toEqual(['claude']);
  });
  it('are refused when damaged, never replaced by the defaults', async () => {
    writeFileSync(path.join(dir, 'kumi-ai.json'), '{ broken');
    await expect(readSettings()).rejects.toThrow();
  });
  it('say what is wrong', () => {
    const base = defaultSettings();
    expect(() => parseSettings({ ...base, companies: [{ name: 'Acme', mailboxes: ['acme.com'] }] })).toThrow(/Acme: "acme.com"/);
    expect(() => parseSettings({ ...base, companies: [{ name: 'Acme', mailboxes: [] }] })).toThrow(/at least one mailbox/);
    expect(() => parseSettings({ ...base, everyoneElse: { countries: ['Thailand'], allowed: [] } })).toThrow(/THAILAND/);
    expect(() => parseSettings({ ...base, providers: { grok: { dailyLimit: -1 } } })).toThrow(/Grok/);
  });
  it('take a local address on the network but not a cloud metadata one', () => {
    expect(checkLocalUrl('http://192.168.1.20:11434/v1/')).toBe('http://192.168.1.20:11434/v1');
    for (const bad of ['http://169.254.169.254/latest', 'http://metadata.google.internal/', 'file:///etc/passwd', 'http://u:p@10.0.0.1/', 'nope']) {
      expect(() => checkLocalUrl(bad), bad).toThrow();
    }
  });
});

describe('who gets which provider', () => {
  it('follows the order', async () => {
    const settings = await three((s) => { s.order = ['openai', 'claude', ...s.order.filter((id) => id !== 'openai' && id !== 'claude')]; });
    expect(providersFor(settings, 'ann@acme.com', TH)).toEqual(['openai', 'claude', 'deepseek']);
  });
  it('gives a company only what it may use, and nothing whose rules leave out one of its countries', async () => {
    const settings = await three((s) => {
      s.companies = [
        { name: 'Both', mailboxes: ['boss@acme.com'], countries: ['TH', 'HK'], allowed: ['claude', 'openai'] },
        { name: 'Acme', mailboxes: ['*@acme.com'], countries: ['TH'], allowed: ['openai'] },
      ];
    });
    expect(providersFor(settings, 'Ann@Acme.com', TH)).toEqual(['openai']);
    expect(refusal(settings, 'claude', 'ann@acme.com', TH)).toBe('company');
    expect(providersFor(settings, 'boss@acme.com', TH)).toEqual([]);
    expect(refusal(settings, 'claude', 'boss@acme.com', TH)).toBe('company_country');
    expect(providersFor(settings, 'eve@notacme.com', TH)).toContain('claude');
  });
  it('takes providers away by location and never adds one; an unknown place counts as not allowed', async () => {
    const settings = await three((s) => { s.checkLocation = true; s.providers.deepseek.countries = ['*']; s.everyoneElse.allowed = ['claude', 'openai']; });
    expect(providersFor(settings, 'ann@acme.com', TH)).toEqual(['claude', 'openai']);
    expect(providersFor(settings, 'ann@acme.com', { ...TH, country: 'HK' })).toEqual([]);
    expect(providersFor(settings, 'ann@acme.com', { ...TH, country: null })).toEqual([]);
    expect(refusedHere(settings, 'claude', { ...TH, country: 'HK' })).toBe('location');
  });
  it('leaves only a local model on the own network without third-party traffic', async () => {
    const settings = await three((s) => { Object.assign(s.providers.local, { inUse: true, model: 'm', baseUrl: 'http://192.168.1.20:11434/v1' }); });
    expect(providersFor(settings, 'ann@acme.com', { ...TH, noThirdParty: true })).toEqual(['local']);
    settings.providers.local.baseUrl = 'https://llm.example.com/v1';
    expect(providersFor(settings, 'ann@acme.com', { ...TH, noThirdParty: true })).toEqual([]);
  });
  it('reads Cloudflare\'s country', () => {
    expect(requestCountry(new Headers({ 'cf-ipcountry': 'th' }))).toBe('TH');
    expect(requestCountry(new Headers({ 'cf-ipcountry': 'XX' }))).toBeNull();
    expect(requestCountry(new Headers({ 'cf-ipcountry': 'T1' }))).toBeNull();
    expect(requestCountry(new Headers())).toBeNull();
  });
});

describe('asking in order', () => {
  const never = new AbortController().signal;
  const failing = (...codes: (AiError['code'] | null)[]) => {
    const asked: string[] = [];
    const work = async (provider: AiProvider) => {
      asked.push(provider.name);
      const code = codes[asked.length - 1];
      if (code) throw new AiError(code, 'x');
      return 'answer';
    };
    return { asked, work };
  };
  it('moves on when a provider is down, and not when it declined', async () => {
    const settings = await three();
    const down = failing('busy', 'sign_in', null);
    expect(await askInOrder(settings, ['claude', 'openai', 'deepseek'], down.work, never, 5000)).toEqual({ value: 'answer', provider: 'deepseek' });
    const declined = failing('declined');
    await expect(askInOrder(settings, ['claude', 'openai'], declined.work, never, 5000)).rejects.toMatchObject({ code: 'declined' });
    expect(declined.asked).toHaveLength(1);
  });
  it('asks nobody else once the user gave up', async () => {
    const settings = await three();
    const user = new AbortController();
    const work = vi.fn(async () => { user.abort(); throw new AiError('failed', 'x'); });
    await expect(askInOrder(settings, ['claude', 'openai'], work, user.signal, 5000)).rejects.toMatchObject({ code: 'failed' });
    expect(work).toHaveBeenCalledTimes(1);
  });
  it('steps over a provider at its daily limit, and counts what the others used', async () => {
    const settings = await three((s) => { s.providers.claude.dailyLimit = 1; });
    expect(await reserve('claude', 1)).not.toBeNull();
    const work = async (_p: AiProvider, options: { onUsage?: (u: { inputTokens: number; outputTokens: number }) => void }) => {
      options.onUsage?.({ inputTokens: 1_000_000, outputTokens: 0 });
      return 'answer';
    };
    expect((await askInOrder(settings, ['claude', 'openai'], work, never, 5000)).provider).toBe('openai');
    const usage = await readUsage();
    expect(usage.claude.today.requests).toBe(1);
    expect(usage.openai.today).toMatchObject({ requests: 1, inputTokens: 1_000_000 });
    expect(usage.openai.last30.cost).toBeGreaterThan(0);
  });
  it('holds the limit when many ask at once', async () => {
    const got = await Promise.all(Array.from({ length: 8 }, () => reserve('grok', 3)));
    expect(got.filter(Boolean)).toHaveLength(3);
  });
});
