import { NextRequest, NextResponse } from 'next/server';
import { auditLog } from '@/lib/admin/audit';
import { readJsonBody } from '@/lib/api/json-body';
import { SettingsError, isDay, readAgreed, saveClient } from '@/lib/kumi/assistant/settings';
import { logger } from '@/lib/logger';
import { sameText } from '@/lib/security/same-text';

// Kumi wizard (the clients' sign-up and setup) tells here which plan a client
// has: with Janet or without, and until when it is free. Only from the
// server's own network and with KUMI_CLIENTS_TOKEN; without that setting the
// route is closed. It can't open Janet to clients: the admin does that.

export const runtime = 'nodejs';

const MIN_TOKEN = 32;
const DOMAIN = /^(?=.{4,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'cache-control': 'no-store' } });

export async function PUT(request: NextRequest) {
  const token = process.env.KUMI_CLIENTS_TOKEN?.trim() ?? '';
  // Everything from outside comes through Cloudflare, which adds cf-ray.
  if (token.length < MIN_TOKEN || request.headers.has('cf-ray')) return reply({ error: 'not_found' }, 404);
  if (!sameText(request.headers.get('authorization') ?? '', `Bearer ${token}`)) return reply({ error: 'not_allowed' }, 401);

  const body = await readJsonBody(request) as Record<string, unknown> | undefined;
  const bad = (what: string) => reply({ error: 'bad_request', detail: what }, 400);
  if (!body || typeof body !== 'object') return bad('body');
  const { client, name, domains, countries, janet, freeUntil = null, dailyLimit = null, agreed } = body;
  if (typeof client !== 'string' || !/^[\w.-]{1,100}$/.test(client)) return bad('client');
  if (typeof name !== 'string' || !name.trim()) return bad('name');
  if (!Array.isArray(domains) || domains.length === 0 || domains.length > 50 || !domains.every((d) => typeof d === 'string' && DOMAIN.test(d.toLowerCase()))) return bad('domains');
  if (!Array.isArray(countries) || !countries.every((c) => typeof c === 'string')) return bad('countries');
  if (typeof janet !== 'boolean') return bad('janet');
  if (freeUntil !== null && !isDay(freeUntil)) return bad('freeUntil');
  if (dailyLimit !== null && (typeof dailyLimit !== 'number' || !Number.isInteger(dailyLimit) || dailyLimit < 0)) return bad('dailyLimit');
  // Left out, a yes that is noted stays; null takes it back.
  const yes = agreed === undefined || agreed === null ? agreed : readAgreed(agreed);
  if (yes === null && agreed !== null) return bad('agreed');
  try {
    const { clientsOn } = await saveClient({
      client, name, countries, on: janet, agreed: yes,
      mailboxes: domains.map((d: string) => `*@${d.toLowerCase()}`),
      ...(freeUntil === null ? {} : { freeUntil }),
      ...(dailyLimit === null ? {} : { dailyLimit }),
    });
    await auditLog('kumi-ai.client', { client, janet, freeUntil, ...(yes === undefined ? {} : { agreed: yes }) }, 'kumi-wizard');
    return reply({ ok: true, open: clientsOn });
  } catch (error) {
    if (error instanceof SettingsError) return reply({ error: 'refused', detail: error.message }, 409);
    logger.error('kumi-assistant: a client was not saved', { error: error instanceof Error ? error.message : 'unknown' });
    return reply({ error: 'failed' }, 500);
  }
}
