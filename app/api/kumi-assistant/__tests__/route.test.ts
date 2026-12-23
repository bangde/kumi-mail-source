import { NextRequest } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AiError } from '@/lib/kumi/assistant/provider';

const creds = vi.hoisted(() => ({ value: null as null | { accountName: string; serverUrl: string; trusted: boolean } }));
const provider = vi.hoisted(() => ({ name: 'fake', summarise: vi.fn(), draft: vi.fn(), detectMeeting: vi.fn() }));
const twenty = vi.hoisted(() => ({ lookup: vi.fn(), add: vi.fn() }));
const thirdPartyOff = vi.hoisted(() => ({ value: false }));
vi.mock('@/lib/stalwart/credentials', () => ({ getStalwartCredentials: async () => creds.value }));
vi.mock('@/lib/admin/third-party-mode', () => ({ isNoThirdPartyTrafficOn: async () => thirdPartyOff.value }));
vi.mock('@/lib/kumi/assistant/config', async (original) => ({
  ...(await original<typeof import('@/lib/kumi/assistant/config')>()),
  aiProvider: () => provider,
  twentyClient: () => twenty,
}));
const { POST } = await import('../route');

const thread = { subject: 'Hi', messages: [{ from: 'a@b.co', to: 'c@d.co', date: '2026-12-01', text: 'Hello' }] };
let user = 0;
async function post(body: unknown, headers: Record<string, string> = {}) {
  const res = await POST(new NextRequest('http://mail.test/api/kumi-assistant', { method: 'POST', body: JSON.stringify(body), headers }));
  return { status: res.status, data: await res.json() };
}

beforeEach(() => {
  creds.value = { accountName: `u${++user}@kumi.test`, serverUrl: 'https://mail.test', trusted: true };
  thirdPartyOff.value = false;
  vi.stubEnv('ANTHROPIC_API_KEY', 'test');
  vi.stubEnv('TWENTY_API_URL', 'https://crm.test');
  vi.stubEnv('TWENTY_API_KEY', 'test');
  vi.stubEnv('KUMI_ASSISTANT_AI', '');
  vi.stubEnv('KUMI_ASSISTANT_TWENTY', '');
  vi.stubEnv('KUMI_ASSISTANT_TWENTY_USERS', '*@kumi.test');
  vi.stubEnv('KUMI_ASSISTANT_DAILY_LIMIT', '');
  provider.summarise.mockReset().mockResolvedValue('Short');
  provider.draft.mockReset().mockResolvedValue('Dear');
  provider.detectMeeting.mockReset().mockResolvedValue(null);
  twenty.lookup.mockReset().mockResolvedValue({ person: null });
  twenty.add.mockReset().mockResolvedValue({ created: true });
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
    expect((await post({ action: 'status' })).data).toEqual({ ai: 'ready', twenty: 'ready' });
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
    expect((await post({ action: 'summarise', thread })).data).toEqual({ text: 'Short' });
    expect((await post({ action: 'draft', thread, tone: 'short', instructions: 'no' })).data).toEqual({ text: 'Dear' });
    expect(provider.draft.mock.calls[0][0]).toMatchObject({ tone: 'short', instructions: 'no', replyAs: creds.value!.accountName });
    expect((await post({ action: 'meeting', thread, timeZone: 'Asia/Bangkok' })).data).toEqual({ meeting: null });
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
