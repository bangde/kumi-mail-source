// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest } from 'next/server';
import { afterAll, afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiError } from '@/lib/kumi/assistant/provider';

const creds = vi.hoisted(() => ({ value: null as null | { accountName: string; serverUrl: string; trusted: boolean } }));
const provider = vi.hoisted(() => ({ name: 'fake', summarise: vi.fn(), draft: vi.fn(), detectMeeting: vi.fn() }));
const second = vi.hoisted(() => ({ name: 'second', summarise: vi.fn(), draft: vi.fn(), detectMeeting: vi.fn() }));
const twenty = vi.hoisted(() => ({ lookup: vi.fn(), add: vi.fn() }));
const thirdPartyOff = vi.hoisted(() => ({ value: false }));
vi.mock('@/lib/stalwart/credentials', () => ({ getStalwartCredentials: async () => creds.value }));
vi.mock('@/lib/admin/third-party-mode', () => ({ isNoThirdPartyTrafficOn: async () => thirdPartyOff.value }));
vi.mock('@/lib/kumi/assistant/config', async (original) => ({
  ...(await original<typeof import('@/lib/kumi/assistant/config')>()),
  twentyClient: () => twenty,
}));
vi.mock('@/lib/kumi/assistant/claude-provider', () => ({ ClaudeProvider: function ClaudeProvider() { return provider; } }));
vi.mock('@/lib/kumi/assistant/openai-provider', () => ({ OpenAiProvider: function OpenAiProvider() { return second; }, listOpenAiModels: vi.fn() }));
const admin = vi.hoisted(() => ({ session: false, mailAccount: false }));
vi.mock('@/lib/admin/session', () => ({ requireAdminAuth: async () => (admin.session ? { payload: {} } : { error: new Response() }) }));
vi.mock('@/lib/admin/mail-account-admin', () => ({ checkMailAccountAdmin: async () => (admin.mailAccount ? { via: 'superuser' } : null) }));
const { POST } = await import('../route');
const { defaultSettings, saveKey, saveSettings } = await import('@/lib/kumi/assistant/settings');

const dir = mkdtempSync(path.join(tmpdir(), 'kumi-assistant-'));
afterAll(() => rmSync(dir, { recursive: true, force: true }));

const thread = { subject: 'Hi', messages: [{ from: 'a@b.co', to: 'c@d.co', date: '2026-12-01', text: 'Hello' }] };
let user = 0;
async function post(body: unknown, headers: Record<string, string> = {}) {
  const res = await POST(new NextRequest('http://mail.test/api/kumi-assistant', { method: 'POST', body: JSON.stringify(body), headers }));
  return { status: res.status, data: await res.json() };
}

/** Turns Janet on for the mailbox, for whoever the status names. */
async function turnOn() {
  const { data } = await post({ action: 'status' });
  return post({ action: 'turn-on', to: data.to, adult: true });
}

beforeEach(async () => {
  admin.session = false;
  admin.mailAccount = false;
  creds.value = { accountName: `u${++user}@kumi.test`, serverUrl: 'https://mail.test', trusted: true };
  thirdPartyOff.value = false;
  rmSync(path.join(dir, 'kumi-ai.json'), { force: true });
  vi.stubEnv('ADMIN_CONFIG_DIR', dir);
  vi.stubEnv('ADMIN_STATE_DIR', path.join(dir, 'state'));
  vi.stubEnv('SESSION_SECRET', 'test-secret-that-is-long-enough-for-sealing');
  vi.stubEnv('ANTHROPIC_API_KEY', 'test');
  vi.stubEnv('TWENTY_API_URL', 'https://crm.test');
  vi.stubEnv('TWENTY_API_KEY', 'test');
  vi.stubEnv('KUMI_ASSISTANT_AI', '');
  vi.stubEnv('KUMI_ASSISTANT_TWENTY', '');
  vi.stubEnv('KUMI_ASSISTANT_TWENTY_USERS', '*@kumi.test');
  vi.stubEnv('KUMI_ASSISTANT_DAILY_LIMIT', '');
  provider.summarise.mockReset().mockResolvedValue('Short');
  second.summarise.mockReset().mockResolvedValue('From the backup');
  provider.draft.mockReset().mockResolvedValue('Dear');
  provider.detectMeeting.mockReset().mockResolvedValue(null);
  twenty.lookup.mockReset().mockResolvedValue({ person: null });
  twenty.add.mockReset().mockResolvedValue({ created: true });
  await turnOn();
});
afterEach(() => vi.unstubAllEnvs());

describe('who may use it', () => {
  it('refuses other sites, signed-out users and users of a mail server of their own', async () => {
    expect((await post({ action: 'status' }, { 'sec-fetch-site': 'cross-site' })).status).toBe(403);
    creds.value!.trusted = false;
    expect((await post({ action: 'status' })).status).toBe(403);
    creds.value = null;
    expect((await post({ action: 'status' })).status).toBe(401);
  });
});

describe('status', () => {
  it('follows the flags, the keys and the no-third-party mode', async () => {
    expect((await post({ action: 'status' })).data).toEqual({ ai: 'ready', twenty: 'ready', to: ['Anthropic'] });
    vi.stubEnv('KUMI_ASSISTANT_AI', 'off');
    vi.stubEnv('TWENTY_API_KEY', '');
    expect((await post({ action: 'status' })).data).toEqual({ ai: 'off', twenty: 'not_set_up' });
    vi.stubEnv('KUMI_ASSISTANT_AI', '');
    vi.stubEnv('ANTHROPIC_API_KEY', '');
    vi.stubEnv('ANTHROPIC_AUTH_TOKEN', '');
    vi.stubEnv('ANTHROPIC_PROFILE', '');
    vi.stubEnv('ANTHROPIC_CONFIG_DIR', '/nowhere');
    expect((await post({ action: 'status' })).data.ai).toBe('not_set_up');
    expect((await post({ action: 'summarise', thread })).status).toBe(503);
    vi.stubEnv('ANTHROPIC_API_KEY', 'test');
    thirdPartyOff.value = true;
    expect((await post({ action: 'status' })).data.ai).toBe('off');
    expect(provider.summarise).not.toHaveBeenCalled();
  });
  it('keeps Twenty closed unless the mailbox is listed', async () => {
    vi.stubEnv('KUMI_ASSISTANT_TWENTY_USERS', '');
    expect((await post({ action: 'status' })).data.twenty).toBe('off');
    expect((await post({ action: 'twenty-lookup', email: 'a@b.co' })).status).toBe(503);
    vi.stubEnv('KUMI_ASSISTANT_TWENTY_USERS', 'boss@kumi.test, *@crew.test');
    expect((await post({ action: 'twenty-lookup', email: 'a@b.co' })).status).toBe(503);
    vi.stubEnv('TWENTY_API_KEY', '');
    expect((await post({ action: 'status' })).data.twenty).toBe('off');
    vi.stubEnv('TWENTY_API_KEY', 'test');
    creds.value!.accountName = 'Boss@kumi.test';
    expect((await post({ action: 'twenty-lookup', email: 'a@b.co' })).status).toBe(200);
    creds.value!.accountName = 'anyone@crew.test';
    expect((await post({ action: 'twenty-lookup', email: 'a@b.co' })).status).toBe(200);
    creds.value!.accountName = 'evil@notcrew.test';
    expect((await post({ action: 'twenty-lookup', email: 'a@b.co' })).status).toBe(503);
    expect(twenty.lookup).toHaveBeenCalledTimes(2);
  });
});

describe('AI', () => {
  it('answers each action', async () => {
    expect((await post({ action: 'summarise', thread })).data).toEqual({ text: 'Short', by: 'Claude' });
    expect((await post({ action: 'draft', thread, tone: 'short', instructions: 'no' })).data).toEqual({ text: 'Dear', by: 'Claude' });
    expect(provider.draft.mock.calls[0][0]).toMatchObject({ tone: 'short', instructions: 'no', replyAs: creds.value!.accountName });
    expect((await post({ action: 'meeting', thread, timeZone: 'Asia/Bangkok' })).data).toEqual({ meeting: null, by: 'Claude' });
  });
  it('refuses a bad request before it counts or reaches the AI', async () => {
    expect((await post({ action: 'summarise' })).status).toBe(400);
    expect((await post({ action: 'draft', thread, tone: 'rude' })).status).toBe(400);
    expect((await post({ action: 'summarise', thread: { ...thread, messages: [{ ...thread.messages[0], text: 'x'.repeat(400_001) }] } })).status).toBe(413);
    expect(provider.summarise).not.toHaveBeenCalled();
  });
  it('stops at the daily limit of each user, counting failed requests too', async () => {
    vi.stubEnv('KUMI_ASSISTANT_DAILY_LIMIT', '2');
    provider.summarise.mockRejectedValueOnce(new AiError('busy', 'x'));
    expect(await post({ action: 'summarise', thread })).toEqual({ status: 502, data: { error: 'busy' } });
    expect((await post({ action: 'summarise', thread })).status).toBe(200);
    expect(await post({ action: 'summarise', thread })).toEqual({ status: 429, data: { error: 'daily_limit', limit: 2 } });
    expect(provider.summarise).toHaveBeenCalledTimes(2);
    creds.value!.accountName = 'someone-else@kumi.test';
    await turnOn();
    expect((await post({ action: 'summarise', thread })).status).toBe(200);
  });
  it('passes a signal that a cancelled request aborts', async () => {
    let seen: AbortSignal | undefined;
    provider.summarise.mockImplementationOnce((_t: unknown, options: { signal: AbortSignal }) => {
      seen = options.signal;
      return new Promise((_, reject) => options.signal.addEventListener('abort', () => reject(new AiError('failed', 'aborted'))));
    });
    const cancel = new AbortController();
    const pending = POST(new NextRequest('http://mail.test/api/kumi-assistant', { method: 'POST', body: JSON.stringify({ action: 'summarise', thread }), signal: cancel.signal }));
    await vi.waitFor(() => expect(seen).toBeDefined());
    cancel.abort();
    expect((await pending).status).toBe(502);
    expect(seen!.aborted).toBe(true);
  });
});

describe('turning Janet on and off', () => {
  beforeEach(() => { creds.value!.accountName = `new${user}@kumi.test`; });
  it('sends nothing before the person turned Janet on, and says who gets the email', async () => {
    expect((await post({ action: 'status' })).data).toEqual({ ai: 'ask', twenty: 'ready', to: ['Anthropic'] });
    expect(await post({ action: 'summarise', thread })).toEqual({ status: 403, data: { error: 'not_turned_on' } });
    expect(provider.summarise).not.toHaveBeenCalled();
    expect((await post({ action: 'turn-on', to: ['Anthropic'], adult: true })).data.ai).toBe('ready');
    expect((await post({ action: 'summarise', thread })).status).toBe(200);
  });
  it('needs the person to confirm that they are 18 or over, also after an older yes', async () => {
    expect((await post({ action: 'turn-on', to: ['Anthropic'] })).status).toBe(400);
    expect((await post({ action: 'status' })).data.ai).toBe('ask');
    await turnOn();
    const file = path.join(dir, 'state', 'kumi-ai-consent.json');
    writeFileSync(file, readFileSync(file, 'utf8').replaceAll('"adult": true,', ''));
    expect((await post({ action: 'status' })).data.ai).toBe('ask');
  });
  it('stops at once when turned off, for that mailbox only', async () => {
    await turnOn();
    expect((await post({ action: 'turn-off' })).data).toEqual({ ai: 'declined', twenty: 'ready', to: ['Anthropic'] });
    expect((await post({ action: 'summarise', thread })).status).toBe(403);
    creds.value!.accountName = `u${user}@kumi.test`;
    expect((await post({ action: 'status' })).data.ai).toBe('ready');
  });
  it('asks again when another company would get the email', async () => {
    await turnOn();
    const settings = defaultSettings();
    settings.providers.openai.inUse = true;
    await saveSettings(settings);
    await saveKey('openai', 'sk-test-0000000000000000');
    expect((await post({ action: 'status' })).data).toMatchObject({ ai: 'ask', to: ['Anthropic', 'OpenAI'] });
    expect((await post({ action: 'summarise', thread })).status).toBe(403);
    // A page that still shows the old name is no yes to the new one.
    expect((await post({ action: 'turn-on', to: ['Anthropic'], adult: true })).data.ai).toBe('ask');
    expect((await turnOn()).data.ai).toBe('ready');
  });
  it('can\'t be turned on where the admin has it off', async () => {
    vi.stubEnv('KUMI_ASSISTANT_AI', 'off');
    expect((await post({ action: 'turn-on', to: ['Anthropic'], adult: true })).status).toBe(503);
    vi.stubEnv('KUMI_ASSISTANT_AI', '');
    expect((await post({ action: 'status' })).data.ai).toBe('ask');
  });
  it('shows an admin, and nobody else, where to change it', async () => {
    const origin = { origin: 'http://mail.test', 'sec-fetch-site': 'same-origin' };
    vi.stubEnv('KUMI_ASSISTANT_AI', 'off');
    expect((await post({ action: 'status' }, origin)).data).toEqual({ ai: 'off', twenty: 'ready' });
    admin.mailAccount = true;
    expect((await post({ action: 'status' }, origin)).data.adminUrl).toBe('http://mail.test/admin/ai-providers');
    admin.mailAccount = false;
    admin.session = true;
    expect((await post({ action: 'status' }, origin)).data.adminUrl).toBe('http://mail.test/admin/ai-providers');
    vi.stubEnv('KUMI_ASSISTANT_AI', '');
    expect((await post({ action: 'status' }, origin)).data.adminUrl).toBeUndefined();
  });
});

describe('the AI providers page decides', () => {
  const withBackup = async () => {
    const settings = defaultSettings();
    settings.providers.openai.inUse = true;
    await saveSettings(settings);
    await saveKey('openai', 'sk-test-0000000000000000');
    await turnOn();
    return settings;
  };
  it('asks the backup when the main provider is down, and says who answered', async () => {
    await withBackup();
    provider.summarise.mockRejectedValueOnce(new AiError('busy', 'x'));
    expect((await post({ action: 'summarise', thread })).data).toEqual({ text: 'From the backup', by: 'OpenAI' });
  });
  it('does not take a declined email to the next provider', async () => {
    await withBackup();
    provider.summarise.mockRejectedValueOnce(new AiError('declined', 'x'));
    expect(await post({ action: 'summarise', thread })).toEqual({ status: 502, data: { error: 'declined' } });
    expect(second.summarise).not.toHaveBeenCalled();
  });
  it('keeps the AI from a user whose company may use none of them', async () => {
    const settings = await withBackup();
    await saveSettings({ ...settings, companies: [{ name: 'HK', mailboxes: ['*@kumi.test'], countries: ['HK'], allowed: ['claude', 'openai'] }] });
    expect((await post({ action: 'status' })).data.ai).toBe('off');
    expect((await post({ action: 'summarise', thread })).status).toBe(503);
    expect(provider.summarise).not.toHaveBeenCalled();
  });
  it('is off, with Twenty still there, while the settings are damaged', async () => {
    writeFileSync(path.join(dir, 'kumi-ai.json'), '{ broken');
    expect((await post({ action: 'status' })).data).toEqual({ ai: 'off', twenty: 'ready' });
  });
});

describe('a client\'s plan', () => {
  const client = async (rule: object, more: object = {}) => {
    const settings = defaultSettings();
    await saveSettings({ ...settings, clientsOn: true, companies: [{ name: 'Acme', mailboxes: ['*@kumi.test'], countries: ['TH'], allowed: ['claude'], ...rule }], ...more });
  };
  const ask = () => post({ action: 'summarise', thread });
  it('gives free months the lower limit, and names the higher one', async () => {
    await client({ freeUntil: '2999-01-01' }, { limits: { free: 1, paid: 2 } });
    expect((await ask()).status).toBe(200);
    expect(await ask()).toEqual({ status: 429, data: { error: 'daily_limit_free', limit: 1, paid: 2 } });
  });
  it('counts as paying from the day after the last free one, with nothing to run', async () => {
    await client({ freeUntil: '2020-01-01' }, { limits: { free: 0, paid: 1 }, freeBudget: 0 });
    expect((await ask()).status).toBe(200);
    expect((await ask()).data).toEqual({ error: 'daily_limit', limit: 1 });
  });
  it('may have a limit of its own, never above the server\'s', async () => {
    await client({ dailyLimit: 5 }, { limits: { free: 1, paid: 1 } });
    vi.stubEnv('KUMI_ASSISTANT_DAILY_LIMIT', '2');
    expect((await ask()).status).toBe(200);
    expect((await ask()).status).toBe(200);
    expect((await ask()).data).toEqual({ error: 'daily_limit', limit: 2 });
  });
  it('stops only free clients at the monthly cap', async () => {
    await client({ freeUntil: '2999-01-01' }, { freeBudget: 0 });
    expect(await ask()).toEqual({ status: 429, data: { error: 'free_budget' } });
    expect(provider.summarise).not.toHaveBeenCalled();
    await client({}, { freeBudget: 0 });
    expect((await ask()).status).toBe(200);
  });
  it('can leave Janet out', async () => {
    await client({ on: false });
    expect((await post({ action: 'status' })).data.ai).toBe('off');
    expect((await ask()).status).toBe(503);
  });
});

describe('Twenty', () => {
  it('looks up and adds, and checks what it is given', async () => {
    expect((await post({ action: 'twenty-lookup', email: 'a@b.co' })).status).toBe(200);
    expect((await post({ action: 'twenty-lookup', email: 'nope' })).status).toBe(400);
    expect((await post({ action: 'twenty-add', email: 'a@b.co' })).status).toBe(400);
    expect(twenty.add).not.toHaveBeenCalled();
    await post({ action: 'twenty-add', email: 'a@b.co', firstName: 'A', companyName: 'B' });
    expect(twenty.add).toHaveBeenCalledWith({ email: 'a@b.co', firstName: 'A', lastName: '', companyName: 'B' });
  });
});
