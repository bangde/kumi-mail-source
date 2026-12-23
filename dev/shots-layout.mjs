/* global process, console, document, innerWidth */
// Screenshots of the Kumi frame with the mock mail server (dev/start-mock.sh).
// One browser, one sign-in per colour scheme. Usage: node dev/shots-layout.mjs [name ...]
import { createRequire } from 'node:module';
import { mkdirSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const base = process.env.KUMI_URL || 'http://127.0.0.1:3000';
const out = process.env.OUT || 'screenshots/kumi';
mkdirSync(out, { recursive: true });
const only = process.argv.slice(2);
const want = (name) => only.length === 0 || only.includes(name);

const b = await chromium.launch();
async function session(scheme, viewport, shots) {
  const todo = shots.filter(([name]) => want(name));
  if (todo.length === 0) return;
  const ctx = await b.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: 2, locale: 'en-US' });
  await ctx.addInitScript(() => document.addEventListener('DOMContentLoaded', () => {
    const s = document.createElement('style'); s.textContent = 'nextjs-portal{display:none!important}'; document.head.appendChild(s);
  }));
  const p = await ctx.newPage();
  p.on('pageerror', (e) => console.log('PAGE ERROR', e.message));
  await p.goto(base + '/en/login', { waitUntil: 'load', timeout: 180000 });
  await p.getByTestId('login-submit').or(p.getByRole('button', { name: /sign in/i })).first().click();
  await p.waitForURL((u) => !u.pathname.includes('login'), { timeout: 180000 });
  await p.locator('[data-tour="email-list"] [data-menu-row]').first().waitFor({ timeout: 60000 });
  for (const [name, path, act] of todo) {
    try {
      if (path) { // by the bar: the mock server's sign-in does not survive a reload
        await p.locator(`.kumi-topbar a[href$="${path}"]`).click();
        await p.waitForURL((u) => u.pathname.includes(path), { timeout: 60000 });
        await p.waitForTimeout(2500);
      }
      if (act) await act(p);
      await p.waitForTimeout(1200);
      await p.screenshot({ path: `${out}/${name}.png` });
      const wide = await p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      console.log('ok', name, wide > 0 ? `SIDEWAYS SCROLL ${wide}px` : '');
      await p.keyboard.press('Escape');
    } catch (e) { console.log('FAILED', name, e.message.split('\n')[0]); }
  }
  await ctx.close();
}
const open = (n) => async (p) => { await p.locator('[data-tour="email-list"] [data-menu-row]').nth(n).click(); await p.waitForTimeout(1800); };
const desktop = { width: 1440, height: 900 };
const apps = (suffix) => [
  [`inbox${suffix}`, '', open(4)],
  [`calendar${suffix}`, '/calendar'],
  [`contacts${suffix}`, '/contacts'],
  [`drive${suffix}`, '/files'],
  [`settings${suffix}`, '/settings'],
];
await session('light', desktop, [
  ...apps('-light').slice(0, 1),
  ['menu-more', '', (p) => p.locator('[data-tour="nav-more"]').click()],
  ['menu-account', '', (p) => p.getByTestId('account-switcher').click()],
  ['filters', '', (p) => p.locator('.kumi-filter').click()],
  ...apps('-light').slice(1),
]);
await session('dark', desktop, apps('-dark'));
await session('light', { width: 900, height: 800 }, [['inbox-narrow', '', open(4)]]);
await session('light', { width: 390, height: 844 }, [['inbox-phone', '']]);
// Only with dev/start-mock.sh --assistant, and only when named: node dev/shots-layout.mjs assistant
if (only.some((name) => name.startsWith('assistant'))) {
  only.push('assistant-summary', 'assistant-meeting', 'assistant-event', 'assistant-twenty', 'assistant-draft', 'assistant-dark');
  const panel = async (p) => {
    for (let i = 0; i < 40; i++) {
      for (const frame of p.frames()) if (await frame.getByRole('button', { name: 'Summarise' }).count().catch(() => 0)) return frame;
      await p.waitForTimeout(500);
    }
    throw new Error('the assistant panel did not appear');
  };
  const press = async (p, name) => { const f = await panel(p); await f.getByRole('button', { name, exact: true }).click(); await p.waitForTimeout(2500); };
  const wide = { width: 1600, height: 1000 };
  await session('light', wide, [
    ['assistant-summary', '', async (p) => { await open(4)(p); await press(p, 'Summarise'); }],
    ['assistant-twenty', '', async (p) => { await press(p, 'Add to Twenty'); await press(p, 'Save to Twenty'); }],
    ['assistant-meeting', '', (p) => press(p, 'Spot meeting')],
    ['assistant-event', '', async (p) => {
      // The mock mail server never saves events, so answer that one call here the way Stalwart does.
      await p.route('**/api/dev-jmap/api', async (route) => {
        const call = route.request().postDataJSON()?.methodCalls?.find(([name]) => name === 'CalendarEvent/set');
        if (!call) return route.fallback();
        const sent = { ...Object.values(call[1].create)[0], uid: undefined };
        console.log('event sent', JSON.stringify(sent), 'invitations:', call[1].sendSchedulingMessages ?? false);
        const created = Object.fromEntries(Object.keys(call[1].create).map((key) => [key, { id: 'demo-event' }]));
        return route.fulfill({ json: { methodResponses: [['CalendarEvent/set', { accountId: call[1].accountId, created }, call[2]]], sessionState: 's' } });
      });
      await press(p, 'Add to calendar');
      if (await (await panel(p)).getByText('could not be added').count()) throw new Error('the event was not added');
    }],
    ['assistant-draft', '', async (p) => { await press(p, 'Draft reply'); await press(p, 'Write draft'); }],
  ]);
  await session('dark', wide, [['assistant-dark', '', async (p) => { await open(4)(p); await press(p, 'Summarise'); }]]);
}
await b.close();
