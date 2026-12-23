/* global process, console, fetch, FormData, Blob, URL */
// Installs the Kumi Assistant plugin on a Kumi Mail server: turns plugins on (user upload stays off),
// uploads dist-plugins/kumi-assistant-<version>.zip and switches it on.
// Usage: KUMI_URL=https://... KUMI_SECRETS=~/.config/sj-mail/kumi-mail-nas.env node dev/install-plugin.mjs
import { readFileSync } from 'node:fs';
const base = process.env.KUMI_URL || 'http://127.0.0.1:3080';
const secrets = Object.fromEntries(readFileSync(process.env.KUMI_SECRETS || new URL('./.secrets.env', import.meta.url), 'utf8')
  .split('\n').filter((l) => l.includes('=')).map((l) => [l.slice(0, l.indexOf('=')), l.slice(l.indexOf('=') + 1)]));
const manifest = JSON.parse(readFileSync(new URL('../kumi/plugins/kumi-assistant/manifest.json', import.meta.url), 'utf8'));
const zip = new URL(`../dist-plugins/kumi-assistant-${manifest.version}.zip`, import.meta.url);
const h = { Origin: base, 'Content-Type': 'application/json' };
let r = await fetch(base + '/api/admin/auth', { method: 'POST', headers: h, body: JSON.stringify({ password: secrets.ADMIN_PASSWORD }) });
if (!r.ok) throw new Error('admin login ' + r.status);
const cookie = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
const json = { ...h, cookie };

const policy = await (await fetch(base + '/api/admin/policy', { headers: { Origin: base, cookie } })).json();
policy.features = { ...policy.features, pluginsEnabled: true, pluginsUploadEnabled: false };
r = await fetch(base + '/api/admin/policy', { method: 'PUT', headers: json, body: JSON.stringify(policy) });
console.log('plugins on', r.status);

const fd = new FormData(); fd.append('file', new Blob([readFileSync(zip)]), `kumi-assistant-${manifest.version}.zip`);
r = await fetch(base + '/api/admin/plugins', { method: 'POST', headers: { Origin: base, cookie }, body: fd });
const installed = await r.json();
console.log('install', r.status, installed.error || '');
// An admin-installed plugin is managed: the approval table is only for plugins users install.
r = await fetch(base + '/api/admin/plugins', { method: 'PATCH', headers: json, body: JSON.stringify({ id: manifest.id, enabled: true }) });
console.log('enabled', r.status, r.ok ? '' : await r.text());
