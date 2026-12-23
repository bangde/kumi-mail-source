// @vitest-environment node
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { NextRequest, NextResponse } from 'next/server';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const auth = vi.hoisted(() => ({ ok: true, calls: [] as unknown[][] }));
const audit = vi.hoisted(() => vi.fn());
vi.mock('@/lib/admin/session', () => ({
  getClientIP: () => '127.0.0.1',
  requireAdminAuth: async (...args: unknown[]) => {
    auth.calls.push(args);
    return auth.ok ? { payload: {} } : { error: NextResponse.json({ error: 'no' }, { status: 401 }) };
  },
}));
vi.mock('@/lib/admin/audit', () => ({ auditLog: audit }));
vi.mock('@/lib/admin/third-party-mode', () => ({ isNoThirdPartyTrafficOn: async () => false }));
const { GET, POST, PUT } = await import('@/app/api/admin/kumi-ai/route');

const KEY = 'sk-very-secret-key-abcd';
const fetchFn = vi.fn<typeof fetch>();
let dir: string;
const request = (method: string, body?: unknown, headers: Record<string, string> = {}) =>
  new NextRequest('http://mail.test/api/admin/kumi-ai', { method, headers, ...(body ? { body: JSON.stringify(body) } : {}) });
const post = async (body: unknown, headers?: Record<string, string>) => {
  const res = await POST(request('POST', body, headers));
  return { status: res.status, text: await res.clone().text(), data: await res.json() };
};

beforeEach(() => {
  auth.ok = true;
  auth.calls = [];
  audit.mockReset();
  fetchFn.mockReset().mockImplementation(async () => Response.json({ choices: [{ finish_reason: 'stop', message: { content: 'Short' } }], usage: { prompt_tokens: 1000, completion_tokens: 100 } }));
  vi.stubGlobal('fetch', fetchFn);
  dir = mkdtempSync(path.join(tmpdir(), 'kumi-ai-route-'));
  vi.stubEnv('ADMIN_CONFIG_DIR', dir);
  vi.stubEnv('ADMIN_STATE_DIR', path.join(dir, 'state'));
  vi.stubEnv('SESSION_SECRET', 'test-secret-that-is-long-enough-for-sealing');
});
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); rmSync(dir, { recursive: true, force: true }); });

describe('AI providers admin route', () => {
  it('is for full admins: no permission is named, which refuses delegated ones', async () => {
    await GET(request('GET'));
    expect(auth.calls[0]).toHaveLength(1);
    auth.ok = false;
    expect((await GET(request('GET'))).status).toBe(401);
    expect((await PUT(request('PUT', {}))).status).toBe(401);
    expect((await post({ action: 'set-key', provider: 'openai', key: KEY })).status).toBe(401);
    expect(() => readFileSync(path.join(dir, 'kumi-ai.json'))).toThrow();
  });
  it('takes a key and never gives it back, in an answer or the audit log', async () => {
    const saved = await post({ action: 'set-key', provider: 'openai', key: KEY });
    expect(saved.data.keys.openai).toMatchObject({ state: 'saved', ready: true, hint: 'abcd' });
    const seen = saved.text + await (await GET(request('GET'))).text() + JSON.stringify(audit.mock.calls);
    expect(seen).not.toContain(KEY);
    expect(seen).not.toContain('sealed');
    expect((await post({ action: 'set-key', provider: 'openai', key: 'two words here' })).status).toBe(400);
    expect((await post({ action: 'delete-key', provider: 'openai' })).data.keys.openai.state).toBe('missing');
  });
  it('tests a provider that is not used for email, with its cost', async () => {
    expect((await post({ action: 'try', provider: 'openai', task: 'summarise', sample: 'supplier' })).data).toMatchObject({ ok: false, code: 'not_set_up' });
    await post({ action: 'set-key', provider: 'openai', key: KEY });
    const { data } = await post({ action: 'try', provider: 'openai', task: 'summarise', sample: 'supplier' });
    expect(data).toMatchObject({ ok: true, text: 'Short', inputTokens: 1000, outputTokens: 100 });
    expect(data.cost).toBeGreaterThan(0);
    fetchFn.mockImplementation(async () => Response.json({ error: { message: `Incorrect key ${KEY}` } }, { status: 401 }));
    const failed = await post({ action: 'try', provider: 'openai', task: 'summarise', sample: 'supplier' });
    expect(failed.data).toMatchObject({ ok: false, code: 'sign_in' });
    expect(failed.text).not.toContain(KEY);
  });
  it('holds a test to the location rules too', async () => {
    await post({ action: 'set-key', provider: 'openai', key: KEY });
    const { settings } = await (await GET(request('GET'))).json();
    expect((await PUT(request('PUT', { ...settings, checkLocation: true }))).status).toBe(200);
    const ask = (country: string) => post({ action: 'try', provider: 'openai', task: 'summarise', sample: 'supplier' }, { 'cf-ipcountry': country });
    expect((await ask('HK')).data).toMatchObject({ ok: false, code: 'location' });
    expect(fetchFn).not.toHaveBeenCalled();
    expect((await ask('TH')).data.ok).toBe(true);
  });
  it('says what is wrong with settings, and explains what a mailbox gets', async () => {
    const { settings } = await (await GET(request('GET'))).json();
    const bad = await PUT(request('PUT', { ...settings, everyoneElse: { countries: ['Thailand'], allowed: [] } }));
    expect(bad.status).toBe(400);
    expect((await bad.json()).error).toMatch(/two-letter/);
    await post({ action: 'set-key', provider: 'claude', key: KEY });
    const { data } = await post({ action: 'check-user', user: 'ann@acme.com' });
    expect(data).toMatchObject({ company: null, on: true, order: ['claude'] });
    expect(data.refused.openai).toBe('not_in_use');
  });
});
