/* global process, console, fetch, URL, FormData, Blob */
// Installs kumi/theme as an admin theme and makes it the default (light/dark follow the system).
// Uses the admin password from dev/.secrets.env (never printed). Usage: node dev/install-theme.mjs
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const base = process.env.KUMI_URL || 'http://127.0.0.1:3000';
const secrets = Object.fromEntries(readFileSync(process.env.KUMI_SECRETS || new URL('./.secrets.env', import.meta.url), 'utf8')
  .split('\n').filter(Boolean).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const zip = '/tmp/kumi-theme.zip';
execFileSync('rm', ['-f', zip]);
execFileSync('zip', ['-qj', zip, 'kumi/theme/manifest.json', 'kumi/theme/skin.css']);
const h = { Origin: base, 'Content-Type': 'application/json' };
let r = await fetch(base + '/api/admin/auth', { method: 'POST', headers: h, body: JSON.stringify({ password: secrets.ADMIN_PASSWORD }) });
if (!r.ok) throw new Error('admin login ' + r.status + ' ' + (await r.text()));
const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const fd = new FormData(); fd.append('file', new Blob([readFileSync(zip)]), 'kumi-theme.zip');
r = await fetch(base + '/api/admin/themes', { method: 'POST', headers: { Origin: base, cookie }, body: fd });
const out = await r.json(); console.log('theme install', r.status, out.error || '', (out.warnings || []).join('; '));
r = await fetch(base + '/api/admin/policy', { headers: { Origin: base, cookie } });
const policy = await r.json();
policy.themePolicy = { ...(policy.themePolicy || {}), defaultThemeId: 'kumi-crew' };
r = await fetch(base + '/api/admin/policy', { method: 'PUT', headers: { ...h, cookie }, body: JSON.stringify(policy) });
console.log('default theme set', r.status, r.ok ? '' : await r.text());
