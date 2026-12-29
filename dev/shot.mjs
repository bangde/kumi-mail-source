/* global process, console, document */
// Headless screenshots for Kumi Mail. Usage: node dev/shot.mjs <name> <path> [w] [h] [light|dark] [login|email-next|thai]
// "login" = click the mock one-click sign-in first (mock mode only).
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const [name, path = '/', w = '1440', h = '900', scheme = 'light', action = ''] = process.argv.slice(2);
const base = process.env.KUMI_URL || 'http://127.0.0.1:3000';
const b = await chromium.launch();
const ctx = await b.newContext({ viewport: { width: +w, height: +h }, colorScheme: scheme, deviceScaleFactor: 2, locale: action === 'thai' ? 'th-TH' : 'en-US' });
const p = await ctx.newPage();
await ctx.addInitScript(() => { const st = () => { const s = document.createElement('style'); s.textContent = 'nextjs-portal{display:none!important}'; document.documentElement.appendChild(s); }; if (document.documentElement) st(); else document.addEventListener('DOMContentLoaded', st); });
const errors = []; p.on('pageerror', (e) => errors.push(e.message));
if (action === 'login') {
  await p.goto(base + '/en/login', { waitUntil: 'networkidle', timeout: 120000 });
  await p.getByTestId('login-submit').or(p.getByRole('button', { name: /sign in/i })).first().click();
  await p.waitForURL((u) => !u.pathname.includes('login'), { timeout: 120000 });
  await p.waitForTimeout(4000);
  if (process.env.OPEN_FIRST) { await p.locator('[data-tour="email-list"] [data-menu-row]').first().click(); await p.waitForTimeout(2500); }
  if (path !== '/') { await p.goto(base + path, { waitUntil: 'networkidle' }); await p.waitForTimeout(2500); }
} else {
  await p.goto(base + path, { waitUntil: 'load', timeout: 120000 });
  await p.waitForSelector('.kumi-login-title', { timeout: 60000 }).catch(() => {});
  await p.waitForTimeout(2500);
  if (action === 'email-next') {
    await p.locator('input[type=email], input[name=username], input#username').first().fill('you@kumicrew.com');
    await p.getByTestId('kumi-login-next').click();
    await p.waitForTimeout(800);
  }
}
await p.screenshot({ path: `screenshots/${name}.png` });
console.log(name, 'title:', await p.title(), errors.length ? 'ERRORS: ' + errors.join(' | ') : '');
await b.close();
