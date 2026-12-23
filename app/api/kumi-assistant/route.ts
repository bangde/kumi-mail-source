import { NextRequest, NextResponse } from 'next/server';
import { isNoThirdPartyTrafficOn } from '@/lib/admin/third-party-mode';
import { invalidJsonBody, notAuthenticated } from '@/lib/api/responses';
import { readJsonBody } from '@/lib/api/json-body';
import { aiProvider, aiState, dailyLimit, twentyClient, twentyState, type CardState } from '@/lib/kumi/assistant/config';
import { AiError, DRAFT_TONES, type AssistantThread, type DraftTone } from '@/lib/kumi/assistant/provider';
import { TwentyError } from '@/lib/kumi/assistant/twenty';
import { logger } from '@/lib/logger';
import { rejectCrossOriginRequest } from '@/lib/security/same-origin';
import { getStore } from '@/lib/shared-store';
import { getStalwartCredentials } from '@/lib/stalwart/credentials';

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
  const ai: CardState = (await isNoThirdPartyTrafficOn()) ? 'off' : aiState();
  const twenty = twentyState(user);

  switch (body.action) {
    case 'status':
      return reply({ ai, twenty });
    case 'summarise':
    case 'draft':
    case 'meeting':
      return ai === 'ready' ? runAi(request, body, user, creds.serverUrl) : refuse(ai, 503);
    case 'twenty-lookup':
    case 'twenty-add':
      return twenty === 'ready' ? runTwenty(body) : refuse(twenty, 503);
    default:
      return refuse('bad_request', 400);
  }
}

async function runAi(request: NextRequest, body: Record<string, unknown>, user: string, serverUrl: string) {
  const thread = readThread(body.thread);
  if (thread === 'bad_request') return refuse(thread, 400);
  if (thread === 'too_long') return refuse(thread, 413);
  const tone = body.tone as DraftTone;
  if (body.action === 'draft' && !DRAFT_TONES.includes(tone)) return refuse('bad_request', 400);

  const limit = dailyLimit();
  const { counters } = getStore();
  const key = `kumi-assistant:${serverUrl}:${user}`;
  const reserved = await counters.reserve([{ key, max: limit, windowMs: DAY_MS }]);
  if (!reserved.ok) return refuse('daily_limit', 429, { limit });

  const options = { signal: AbortSignal.any([request.signal, AbortSignal.timeout(AI_TIMEOUT_MS)]) };
  try {
    const provider = aiProvider();
    if (body.action === 'summarise') return reply({ text: await provider.summarise(thread, options) });
    if (body.action === 'draft') {
      const instructions = text(body.instructions, 2000) || undefined;
      const replyAs = text(body.replyAs, 300) || user;
      return reply({ text: await provider.draft({ thread, tone, replyAs, instructions }, options) });
    }
    return reply({ meeting: await provider.detectMeeting({ thread, timeZone: text(body.timeZone, 64) || 'UTC' }, options) });
  } catch (error) {
    // Counted when it started, whatever happened next: a failed, cut-off or
    // cancelled request may still have cost money. A cancel (the user left, the
    // timeout) aborts the Claude request through the signal above.
    const code = error instanceof AiError ? error.code : 'failed';
    const status = (error as { cause?: { status?: unknown } } | null)?.cause?.status;
    logger.warn('kumi-assistant: AI request failed', { action: String(body.action), code, ...(typeof status === 'number' ? { status } : {}) });
    return refuse(code, 502);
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
