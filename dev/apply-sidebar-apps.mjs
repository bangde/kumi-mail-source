/* global process, console, URL, fetch */
// Gives every user the sidebar apps in kumi/policy/sidebar-apps.json (Admin > Policy > default sidebar apps).
// Uses the admin password from dev/.secrets.env (never printed).
// Usage: node dev/apply-sidebar-apps.mjs   (KUMI_URL=https://... for another server)
import { readFileSync } from 'node:fs';

const base = process.env.KUMI_URL || 'http://127.0.0.1:3080';
const secrets = Object.fromEntries(readFileSync(process.env.KUMI_SECRETS || new URL('./.secrets.env', import.meta.url), 'utf8')
  .split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const apps = JSON.parse(readFileSync(new URL('../kumi/policy/sidebar-apps.json', import.meta.url), 'utf8'));
const h = { Origin: base, 'Content-Type': 'application/json' };
let r = await fetch(base + '/api/admin/auth', { method: 'POST', headers: h, body: JSON.stringify({ password: secrets.ADMIN_PASSWORD }) });
if (!r.ok) throw new Error('admin login ' + r.status);
const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
r = await fetch(base + '/api/admin/policy', { headers: { Origin: base, cookie } });
const policy = await r.json();
r = await fetch(base + '/api/admin/policy', { method: 'PUT', headers: { ...h, cookie }, body: JSON.stringify({ ...policy, defaultSidebarApps: apps }) });
if (!r.ok) throw new Error('save ' + r.status + ' ' + (await r.text()));
r = await fetch(base + '/api/admin/policy', { headers: { Origin: base, cookie } });
console.log('sidebar apps now:', (await r.json()).defaultSidebarApps.map((a) => `${a.name} (${a.openMode})`).join(', '));
