import { NextRequest, NextResponse } from 'next/server';
import { configManager } from '@/lib/admin/config-manager';
import { checkMailAccountAdmin } from '@/lib/admin/mail-account-admin';
import { requireAdminAuth } from '@/lib/admin/session';
import { getStalwartAdminAccessMode } from '@/lib/admin/stalwart-admin-access';
import { isNoThirdPartyTrafficOn } from '@/lib/admin/third-party-mode';
import { invalidJsonBody, notAuthenticated } from '@/lib/api/responses';
import { readJsonBody } from '@/lib/api/json-body';
import { aiState, planOf, twentyClient, twentyState, type JanetStatus } from '@/lib/kumi/assistant/config';
import { PROVIDERS, type ProviderId } from '@/lib/kumi/assistant/catalog';
import { choiceState, companiesOf, readChoice, saveChoice } from '@/lib/kumi/assistant/consent';
import { likelyUsage } from '@/lib/kumi/assistant/free-budget';
import { AiError, DRAFT_TONES, type AiCallOptions, type AiProvider, type AssistantThread, type DraftTone } from '@/lib/kumi/assistant/provider';
import { askInOrder, providersFor, requestCountry, type Settings } from '@/lib/kumi/assistant/router';
import { readSettings } from '@/lib/kumi/assistant/settings';
import { TwentyError } from '@/lib/kumi/assistant/twenty';
import { httpUrlOrEmpty } from '@/lib/config-validation';
import { logger } from '@/lib/logger';
import { rejectCrossOriginRequest } from '@/lib/security/same-origin';
import { getStore } from '@/lib/shared-store';
import { getStalwartCredentials, type StalwartCredentials } from '@/lib/stalwart/credentials';

// The server half of the Kumi Assistant plugin (kumi/plugins/kumi-assistant),
// which posts here through api.http.post. The AI key and the Twenty key stay
// on this side. An email reaches the AI only in a request the user's click
// made, and neither emails nor answers are logged or stored.

export const runtime = 'nodejs';
export const maxDuration = 120;

const MAX_MESSAGES = 50;
const MAX_THREAD_CHARS = 400_000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Just under the two minutes the plugin waits for an answer. */
const AI_TIMEOUT_MS = 110_000;

const reply = (body: Record<string, unknown>, status = 200) =>
  NextResponse.json(body, { status, headers: { 'cache-control': 'no-store' } });
const refuse = (error: string, status: number, extra?: Record<string, unknown>) => reply({ error, ...extra }, status);

const text = (value: unknown, max: number): string => (typeof value === 'string' ? value.trim().slice(0, max) : '');

/** The thread a request carries; a code when it can't be used. Never shortened silently. */
function readThread(value: unknown): AssistantThread | 'bad_request' | 'too_long' {
  const thread = value as { subject?: unknown; messages?: unknown } | null;
  if (!thread || !Array.isArray(thread.messages) || thread.messages.length === 0) return 'bad_request';
  if (thread.messages.length > MAX_MESSAGES) return 'too_long';
  const messages = thread.messages.map((m: Record<string, unknown> | null) => ({
    from: text(m?.from, 500),
    to: text(m?.to, 2000),
    date: text(m?.date, 40),
    text: typeof m?.text === 'string' ? m.text : '',
  }));
  if (messages.every((m) => !m.text.trim())) return 'bad_request';
  if (messages.reduce((sum, m) => sum + m.text.length, 0) > MAX_THREAD_CHARS) return 'too_long';
  return { subject: text(thread.subject, 1000), messages };
}

const EMAIL_RE = /^[^\s@"<>]{1,200}@[^\s@"<>]{1,250}$/;

export async function POST(request: NextRequest) {
  const crossOrigin = rejectCrossOriginRequest(request);
  if (crossOrigin) return crossOrigin;
  const creds = await getStalwartCredentials(request);
  if (!creds) return notAuthenticated();
  // Anyone can sign in to a mail server they brought themselves; the keys are for this server's users.
  if (!creds.trusted) return refuse('not_allowed', 403);

  const body = await readJsonBody(request);
  if (!body || typeof body !== 'object') return invalidJsonBody();
  const user = creds.accountName;
  // Settings that can't be read switch the AI off; Twenty has its own.
  const settings = await readSettings().catch((error: unknown) => {
    logger.error('kumi-assistant: the AI settings can\'t be read', { error: error instanceof Error ? error.message : 'unknown' });
    return null;
  });
  const place = { country: requestCountry(request.headers), noThirdParty: await isNoThirdPartyTrafficOn() };
  const allowed = settings ? aiState(settings, user, place) : 'off';
  const providers = settings && allowed === 'ready' ? providersFor(settings, user, place) : [];
  const to = companiesOf(providers);
  // The admin allows a mailbox; the person in it turns Janet on.
  const ai = allowed === 'ready' ? choiceState(await readChoice(creds.serverUrl, user), to) : allowed;
  const twenty = twentyState(user);
  const pages = allowed === 'ready' ? await ownPages() : {};
  const status = (now: JanetStatus['ai']): JanetStatus => ({ ai: now, twenty, ...(allowed === 'ready' ? { to, ...pages } : {}) });

  switch (body.action) {
    case 'status':
      return reply({ ...status(ai), ...(allowed === 'ready' ? {} : await adminPart(request, creds)) });
    case 'turn-on': {
      if (allowed !== 'ready') return refuse(allowed, 503);
      // The words beside the button say that pressing it confirms this.
      if (body.adult !== true) return refuse('bad_request', 400);
      // Only for the companies the person was shown; when they have changed since, the answer asks again.
      const shown = Array.isArray(body.to) ? to.filter((name) => (body.to as unknown[]).includes(name)) : [];
      return reply({ ...status(choiceState(await saveChoice(creds.serverUrl, user, true, shown), to)) });
    }
    case 'turn-off':
      await saveChoice(creds.serverUrl, user, false, []);
      return reply({ ...status(allowed === 'ready' ? 'declined' : allowed) });
    case 'summarise':
    case 'draft':
    case 'meeting':
      return settings && ai === 'ready'
        ? runAi(request, body, user, creds.serverUrl, settings, providers)
        : refuse(allowed === 'ready' ? 'not_turned_on' : allowed, allowed === 'ready' ? 403 : 503);
    case 'twenty-lookup':
    case 'twenty-add':
      return twenty === 'ready' ? runTwenty(body) : refuse(twenty, 503);
    default:
      return refuse('bad_request', 400);
  }
}

/** Privacy and Terms, for the words beside "Turn on Janet". */
async function ownPages(): Promise<Pick<JanetStatus, 'privacyUrl' | 'termsUrl'>> {
  await configManager.ensureLoaded();
  const page = (key: string) => httpUrlOrEmpty(configManager.get<string>(key, ''));
  const [privacyUrl, termsUrl] = [page('loginPrivacyPolicyUrl'), page('loginImprintUrl')];
  return { ...(privacyUrl ? { privacyUrl } : {}), ...(termsUrl ? { termsUrl } : {}) };
}

/** Where an admin can change it; nothing for everybody else. */
async function adminPart(request: NextRequest, creds: StalwartCredentials): Promise<Pick<JanetStatus, 'adminUrl'>> {
  const origin = request.headers.get('origin');
  if (!origin) return {};
  const admin = !('error' in await requireAdminAuth(request))
    || (await checkMailAccountAdmin(request, await getStalwartAdminAccessMode(), { creds })) !== null;
  return admin ? { adminUrl: `${origin}/admin/ai-providers` } : {};
}

async function runAi(
  request: NextRequest, body: Record<string, unknown>, user: string, serverUrl: string, settings: Settings, providers: ProviderId[],
) {
  const thread = readThread(body.thread);
  if (thread === 'bad_request') return refuse(thread, 400);
  if (thread === 'too_long') return refuse(thread, 413);
  const tone = body.tone as DraftTone;
  if (body.action === 'draft' && !DRAFT_TONES.includes(tone)) return refuse('bad_request', 400);

  const { free, limit } = planOf(settings, user);
  const { counters } = getStore();
  const key = `kumi-assistant:${serverUrl}:${user}`;
  const reserved = await counters.reserve([{ key, max: limit, windowMs: DAY_MS }]);
  if (!reserved.ok) {
    return free && settings.limits.paid > limit
      ? refuse('daily_limit_free', 429, { limit, paid: settings.limits.paid })
      : refuse('daily_limit', 429, { limit });
  }
  const freeUse = free ? { budget: settings.freeBudget, likely: likelyUsage(thread) } : undefined;

  const ask = async <T>(work: (provider: AiProvider, options: AiCallOptions) => Promise<T>) => {
    const { value, provider } = await askInOrder(settings, providers, work, request.signal, AI_TIMEOUT_MS, freeUse);
    // The panel says who answered, since that is who got the email.
    return { value, by: PROVIDERS[provider].name };
  };
  try {
    if (body.action === 'summarise') {
      const { value, by } = await ask((provider, options) => provider.summarise(thread, options));
      return reply({ text: value, by });
    }
    if (body.action === 'draft') {
      const instructions = text(body.instructions, 2000) || undefined;
      const replyAs = text(body.replyAs, 300) || user;
      const { value, by } = await ask((provider, options) => provider.draft({ thread, tone, replyAs, instructions }, options));
      return reply({ text: value, by });
    }
    const timeZone = text(body.timeZone, 64) || 'UTC';
    const { value, by } = await ask((provider, options) => provider.detectMeeting({ thread, timeZone }, options));
    return reply({ meeting: value, by });
  } catch (error) {
    // Counted when it started, whatever happened next: a failed, cut-off or
    // cancelled request may still have cost money. A cancel (the user left, the
    // timeout) aborts the provider's request through the signal above.
    const code = error instanceof AiError ? error.code : 'failed';
    return refuse(code, code === 'free_budget' ? 429 : 502);
  }
}

async function runTwenty(body: Record<string, unknown>) {
  const email = text(body.email, 320);
  if (!EMAIL_RE.test(email)) return refuse('bad_request', 400);
  try {
    if (body.action === 'twenty-lookup') return reply({ ...(await twentyClient().lookup(email)) });
    const firstName = text(body.firstName, 200);
    const lastName = text(body.lastName, 200);
    if (!firstName && !lastName) return refuse('bad_request', 400);
    return reply({ ...(await twentyClient().add({ email, firstName, lastName, companyName: text(body.companyName, 200) })) });
  } catch (error) {
    const code = error instanceof TwentyError ? error.code : 'failed';
    logger.warn('kumi-assistant: Twenty request failed', { action: String(body.action), code });
    return refuse(code === 'sign_in' ? 'twenty_sign_in' : code === 'unreachable' ? 'twenty_unreachable' : 'twenty_failed', 502);
  }
}
