import { NextRequest, NextResponse } from 'next/server';
import { auditLog } from '@/lib/admin/audit';
import { configWriteErrorResponse } from '@/lib/admin/config-read-only-response';
import { isConfigReadOnly } from '@/lib/admin/paths';
import { getClientIP, requireAdminAuth } from '@/lib/admin/session';
import { isNoThirdPartyTrafficOn } from '@/lib/admin/third-party-mode';
import { readJsonBody } from '@/lib/api/json-body';
import { PROVIDER_IDS, isProviderId, listPrice, type ProviderId } from '@/lib/kumi/assistant/catalog';
import { aiLockedOff, dailyLimit, planOf } from '@/lib/kumi/assistant/config';
import { freeSpent } from '@/lib/kumi/assistant/free-budget';
import { AiError, DRAFT_TONES, type AiUsage, type AssistantThread, type DraftTone } from '@/lib/kumi/assistant/provider';
import { askOne, isSetUp, keyState, listModels, providersFor, refusal, refusedHere, requestCountry, ruleFor, type Place, type Settings } from '@/lib/kumi/assistant/router';
import { SAMPLES } from '@/lib/kumi/assistant/samples';
import { SettingsError, deleteKey, parseSettings, readAgreed, readSettings, saveAgreed, saveKey, saveSettings } from '@/lib/kumi/assistant/settings';
import { readUsage } from '@/lib/kumi/assistant/usage';
import { logger } from '@/lib/logger';

// The AI providers page of the admin panel. Full admins only: requireAdminAuth
// without a permission refuses delegated ones. A key comes in here once and is
// never sent back.

export const runtime = 'nodejs';
export const maxDuration = 120;

const TRY_TIMEOUT_MS = 100_000;
const LIST_TIMEOUT_MS = 20_000;
const MAX_TEXT = 20_000;

const reply = (body: unknown, status = 200) => NextResponse.json(body, { status, headers: { 'cache-control': 'no-store' } });

async function placeOf(request: NextRequest): Promise<Place> {
  return { country: requestCountry(request.headers), noThirdParty: await isNoThirdPartyTrafficOn() };
}

async function view(settings: Settings, place: Place) {
  const { keys, ...plain } = settings;
  return {
    settings: plain,
    keys: Object.fromEntries(PROVIDER_IDS.map((id) => {
      const state = keyState(settings, id);
      return [id, { state, ready: isSetUp(settings, id), ...(state === 'saved' ? { hint: keys[id]?.hint, savedAt: keys[id]?.savedAt, account: keys[id]?.account } : {}) }];
    })),
    usage: await readUsage(),
    freeSpent: await freeSpent().catch(() => null),
    lockedOff: aiLockedOff(),
    noThirdParty: place.noThirdParty,
    readOnly: isConfigReadOnly(),
    country: place.country,
    userLimit: dailyLimit(),
  };
}

function failure(error: unknown): NextResponse {
  if (error instanceof SettingsError) return reply({ error: error.message }, 400);
  const known = configWriteErrorResponse(error);
  if (known) return known;
  logger.error('kumi-ai admin error', { error: error instanceof Error ? error.message : 'unknown' });
  return reply({ error: 'That did not work. The server log has the reason.' }, 500);
}

export async function GET(request: NextRequest) {
  try {
    const auth = await requireAdminAuth(request);
    if ('error' in auth) return auth.error;
    return reply(await view(await readSettings(), await placeOf(request)));
  } catch (error) {
    return failure(error);
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await requireAdminAuth(request);
    if ('error' in auth) return auth.error;
    const settings = parseSettings(await readJsonBody(request));
    const saved = await saveSettings(settings);
    await auditLog('kumi-ai.settings', {
      on: settings.on,
      order: settings.order.filter((id) => settings.providers[id].inUse),
      companies: settings.companies.length,
      checkLocation: settings.checkLocation,
      clientsOn: settings.clientsOn,
    }, getClientIP(request));
    return reply(await view(saved, await placeOf(request)));
  } catch (error) {
    return failure(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await requireAdminAuth(request);
    if ('error' in auth) return auth.error;
    const body = await readJsonBody(request) as Record<string, unknown> | undefined;
    if (!body || typeof body !== 'object') return reply({ error: 'Nothing to do.' }, 400);
    const place = await placeOf(request);

    if (body.action === 'check-user') {
      const user = typeof body.user === 'string' ? body.user.trim().slice(0, 320) : '';
      const settings = await readSettings();
      const country = typeof body.country === 'string' && /^[A-Za-z]{2}$/.test(body.country) ? body.country.toUpperCase() : null;
      const where = { ...place, country };
      return reply({
        company: ruleFor(settings, user).name,
        ...planOf(settings, user),
        on: settings.on && !aiLockedOff(),
        order: providersFor(settings, user, where),
        refused: Object.fromEntries(settings.order.map((id) => [id, refusal(settings, id, user, where)]).filter(([, why]) => why)),
      });
    }

    if (body.action === 'client-yes' && typeof body.client === 'string') {
      const agreed = body.agreed === null ? null : readAgreed(body.agreed);
      if (!agreed && body.agreed !== null) return reply({ error: 'Enter who said yes, and on which day.' }, 400);
      const saved = await saveAgreed(body.client, agreed);
      await auditLog('kumi-ai.client', { client: body.client, agreed }, getClientIP(request));
      return reply(await view(saved, place));
    }

    const id = body.provider;
    if (!isProviderId(id)) return reply({ error: 'Unknown provider.' }, 400);
    switch (body.action) {
      case 'set-key': {
        const saved = await saveKey(id, typeof body.key === 'string' ? body.key : '');
        await auditLog('kumi-ai.key_saved', { provider: id }, getClientIP(request));
        return reply(await view(saved, place));
      }
      case 'delete-key': {
        const saved = await deleteKey(id);
        await auditLog('kumi-ai.key_removed', { provider: id }, getClientIP(request));
        return reply(await view(saved, place));
      }
      case 'models':
      case 'try': {
        const settings = await readSettings();
        // The place's rules hold for a test as for an email.
        const refused = isSetUp(settings, id) ? refusedHere(settings, id, place) : 'not_set_up';
        if (refused) return reply({ ok: false, code: refused, detail: '' });
        return body.action === 'models' ? await models(settings, id, request.signal) : await tryOne(settings, id, body, request.signal);
      }
      default:
        return reply({ error: 'Unknown action.' }, 400);
    }
  } catch (error) {
    return failure(error);
  }
}

const problem = (error: unknown) => (error instanceof AiError
  ? { ok: false, code: error.code, detail: error.detail }
  : { ok: false, code: 'failed', detail: '' });

async function models(settings: Settings, id: ProviderId, signal: AbortSignal) {
  try {
    return reply({ ok: true, models: await listModels(settings, id, AbortSignal.any([signal, AbortSignal.timeout(LIST_TIMEOUT_MS)])) });
  } catch (error) {
    return reply(problem(error));
  }
}

/** One provider's answer to a sample or typed email, with its time and cost. The page asks for each column on its own. */
async function tryOne(settings: Settings, id: ProviderId, body: Record<string, unknown>, signal: AbortSignal) {
  const typed = typeof body.text === 'string' ? body.text.trim() : '';
  if (typed.length > MAX_TEXT) return reply({ error: `The email is too long to compare. ${MAX_TEXT} characters at most.` }, 400);
  const thread: AssistantThread = typed
    ? { subject: '', messages: [{ from: 'sender@example.com', to: 'you@example.com', date: new Date().toISOString(), text: typed }] }
    : (SAMPLES.find((s) => s.id === body.sample) ?? SAMPLES[0]).thread;
  const tone = DRAFT_TONES.includes(body.tone as DraftTone) ? body.tone as DraftTone : 'friendly';
  const { model } = settings.providers[id];
  let used: AiUsage | null = null;
  const start = Date.now();
  const measured = () => ({
    model,
    ms: Date.now() - start,
    ...(used ? { ...used, cost: listPrice(id, model, used.inputTokens, used.outputTokens) } : {}),
  });
  try {
    const answer = await askOne(settings, id, async (provider, options) => {
      if (body.task === 'draft') return { text: await provider.draft({ thread, tone, replyAs: 'you@example.com' }, options) };
      if (body.task === 'meeting') return { meeting: await provider.detectMeeting({ thread, timeZone: 'Asia/Bangkok' }, options) };
      return { text: await provider.summarise(thread, options) };
    }, AbortSignal.any([signal, AbortSignal.timeout(TRY_TIMEOUT_MS)]), (usage) => { used = usage; });
    return reply({ ok: true, ...answer, ...measured() });
  } catch (error) {
    return reply({ ...problem(error), ...measured() });
  }
}
