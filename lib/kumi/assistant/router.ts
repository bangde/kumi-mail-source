import Anthropic from '@anthropic-ai/sdk';
import { isIntranetHostName } from '@/lib/security/url-guard';
import { logger } from '@/lib/logger';
import { PROVIDERS, type ProviderId } from './catalog';
import { ClaudeProvider } from './claude-provider';
import { hasClaudeSignIn } from './claude-sign-in';
import { hold, priceFor, settle } from './free-budget';
import { GeminiProvider, listGeminiModels } from './gemini-provider';
import { accessToken, forgetToken, readServiceAccount } from './google-sign-in';
import { OpenAiProvider, listOpenAiModels } from './openai-provider';
import { AiError, type AiCallOptions, type AiProvider, type AiUsage } from './provider';
import { openKey, type AiSettings, type CompanyRule, type StoredKey } from './settings';
import { record, reserve } from './usage';

/**
 * Which provider a user's request goes to. A provider is only ever used when
 * the admin put it in use, the user's company may use it, and its country
 * rules allow the company and, with the location check on, the place the user
 * is in. Location takes providers away; it never works around a rule.
 */

export type Settings = AiSettings & { keys: Partial<Record<ProviderId, StoredKey>> };

const BASES = {
  openai: 'https://api.openai.com/v1',
  grok: 'https://api.x.ai/v1',
  deepseek: 'https://api.deepseek.com',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  'gemini-cloud': 'https://aiplatform.googleapis.com/v1/publishers/google',
} as const;

/** With the mock mail server only: dev/mock-assistant.mjs in place of every provider. */
const standIn = () => (process.env.DEV_MOCK_JMAP === 'true' ? process.env.KUMI_ASSISTANT_STAND_IN : undefined);
const baseOf = (id: keyof typeof BASES) => (standIn() ? `${standIn()}/${id}` : BASES[id]);

const CLOUD_HOST = 'aiplatform.googleapis.com';
/** Google Cloud's address for a project: the worldwide one, a group of regions or one region. */
export function cloudBase(project: string, location: string): string {
  const host = location === 'global' ? CLOUD_HOST : location === 'us' || location === 'eu' ? `aiplatform.${location}.rep.googleapis.com` : `${location}-${CLOUD_HOST}`;
  return `https://${host}/v1/projects/${project}/locations/${location}/publishers/google`;
}

export type KeyState = 'saved' | 'server' | 'not_needed' | 'missing' | 'unreadable';

/** 'server': no key saved here, but Claude has a sign-in in the server's environment. */
export function keyState(settings: Settings, id: ProviderId): KeyState {
  const key = openKey(settings.keys[id], id);
  if (key === 'unreadable') return 'unreadable';
  if (key) return 'saved';
  if (id === 'claude' && hasClaudeSignIn()) return 'server';
  if (id === 'local') return 'not_needed';
  return 'missing';
}

/** Whether a request can be made at all: a key, or for a local model its address and name. */
export function isSetUp(settings: Settings, id: ProviderId): boolean {
  if (id === 'local') return Boolean(settings.providers.local.baseUrl && settings.providers.local.model) && keyState(settings, id) !== 'unreadable';
  return ['saved', 'server'].includes(keyState(settings, id));
}

function keyOf(settings: Settings, id: ProviderId): string {
  const key = openKey(settings.keys[id], id);
  return key && key !== 'unreadable' ? key.key : '';
}

export function makeProvider(settings: Settings, id: ProviderId): AiProvider {
  const { model, baseUrl } = settings.providers[id];
  const apiKey = keyOf(settings, id);
  switch (id) {
    case 'claude':
      return new ClaudeProvider(apiKey ? new Anthropic({ apiKey, authToken: null }) : new Anthropic(), model);
    case 'gemini-cloud': {
      const account = readServiceAccount(apiKey);
      if (account) {
        return new GeminiProvider({
          name: id, apiKey: '', model,
          baseUrl: standIn() ? baseOf(id) : cloudBase(account.project, settings.providers[id].location),
          token: {
            get: (signal) => accessToken(account, { signal, ...(standIn() ? { url: `${standIn()}/token` } : {}) }),
            forget: () => forgetToken(account),
          },
        });
      }
      return new GeminiProvider({ name: id, baseUrl: baseOf(id), apiKey, model });
    }
    case 'gemini':
      return new GeminiProvider({ name: id, baseUrl: baseOf(id), apiKey, model });
    case 'openai':
    case 'grok':
    case 'deepseek':
      return new OpenAiProvider({ dialect: id, baseUrl: baseOf(id), apiKey, model });
    case 'local':
      return new OpenAiProvider({ dialect: 'local', baseUrl, apiKey, model });
  }
}

/** The models the key can use; null when the provider has no list. */
export async function listModels(settings: Settings, id: ProviderId, signal?: AbortSignal): Promise<string[] | null> {
  const apiKey = keyOf(settings, id);
  if (PROVIDERS[id].noList) return null;
  if (id === 'gemini') return listGeminiModels({ baseUrl: baseOf(id), apiKey }, signal);
  if (id !== 'claude') return listOpenAiModels({ baseUrl: id === 'local' ? settings.providers.local.baseUrl : baseOf(id), apiKey }, signal);
  const client = apiKey ? new Anthropic({ apiKey, authToken: null }) : new Anthropic();
  try {
    const models: string[] = [];
    for await (const model of client.models.list({ limit: 100 }, { signal })) models.push(model.id);
    return models;
  } catch (error) {
    const refused = error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError;
    throw new AiError(refused ? 'sign_in' : 'failed', 'No list of models', { cause: error, detail: error instanceof Error ? error.message : '' });
  }
}

// ─── Who may use what ───────────────────────────────────────────────────────

export interface Place {
  /** The country the request came from, when known. */
  country: string | null;
  /** The "no third-party traffic" mode: only a model on the own network is left. */
  noThirdParty: boolean;
}

/** The visitor's country as Cloudflare adds it to a request, or null. */
export function requestCountry(headers: Headers): string | null {
  const code = headers.get('cf-ipcountry')?.trim().toUpperCase() ?? '';
  return /^[A-Z]{2}$/.test(code) && code !== 'XX' ? code : null;
}

export function ruleFor(settings: AiSettings, user: string): Omit<CompanyRule, 'name' | 'mailboxes'> & { name: string | null } {
  const me = user.trim().toLowerCase();
  const company = settings.companies.find((c) => c.mailboxes.some((m) => (m.startsWith('*@') ? me.endsWith(m.slice(1)) : m === me)));
  return company ?? { name: null, ...settings.everyoneElse };
}

export type Refusal = 'not_in_use' | 'not_set_up' | 'clients_closed' | 'company_off' | 'no_yes' | 'client_country' | 'test_key' | 'company' | 'no_country' | 'company_country' | 'location' | 'third_party';

const covers = (countries: string[], code: string) => countries.includes('*') || countries.includes(code);

function isOwnNetwork(baseUrl: string): boolean {
  try {
    const { hostname } = new URL(baseUrl);
    return hostname === 'localhost' || /^127\./.test(hostname) || hostname === '[::1]' || isIntranetHostName(hostname);
  } catch {
    return false;
  }
}

/** The rules of a place, which hold for the admin's own tests too. */
export function refusedHere(settings: AiSettings, id: ProviderId, place: Place): Refusal | null {
  const { countries, baseUrl } = settings.providers[id];
  if (place.noThirdParty && !(id === 'local' && isOwnNetwork(baseUrl))) return 'third_party';
  // A place that can't be told counts as not allowed.
  if (settings.checkLocation && !countries.includes('*') && !(place.country && covers(countries, place.country))) return 'location';
  return null;
}

/** Why `user` can't use a provider, or null when they can. */
export function refusal(settings: Settings, id: ProviderId, user: string, place: Place): Refusal | null {
  const rule = ruleFor(settings, user);
  const { inUse, countries } = settings.providers[id];
  if (!inUse) return 'not_in_use';
  if (!isSetUp(settings, id)) return 'not_set_up';
  if (rule.client && !settings.clientsOn) return 'clients_closed';
  if (rule.on === false) return 'company_off';
  if (rule.client && !rule.agreed) return 'no_yes';
  if (rule.client && rule.countries.some((code) => settings.closedCountries.includes(code))) return 'client_country';
  if (!rule.allowed.includes(id)) return 'company';
  // Google wants an API key used for testing only.
  if (rule.client && id === 'gemini-cloud' && !settings.keys[id]?.account) return 'test_key';
  // Without a country nobody could check the provider's rules for it.
  if (rule.client && rule.countries.length === 0 && !countries.includes('*')) return 'no_country';
  if (rule.countries.some((code) => !covers(countries, code))) return 'company_country';
  return refusedHere(settings, id, place);
}

/** The providers a user's request may go to, first choice first. */
export function providersFor(settings: Settings, user: string, place: Place): ProviderId[] {
  return settings.order.filter((id) => refusal(settings, id, user, place) === null);
}

// ─── Asking ─────────────────────────────────────────────────────────────────

export interface Answer<T> {
  value: T;
  provider: ProviderId;
}

/** For a client in its free months: what they all may cost this month, and what this request likely uses. */
export interface FreeUse {
  budget: number;
  likely: AiUsage;
}

/** Counts, asks and records one request to one provider. */
export async function askOne<T>(
  settings: Settings,
  id: ProviderId,
  work: (provider: AiProvider, options: AiCallOptions) => Promise<T>,
  signal: AbortSignal,
  onUsage?: (usage: AiUsage) => void,
  free?: FreeUse,
): Promise<T> {
  const { model, dailyLimit } = settings.providers[id];
  const held = free ? await hold(free.budget, priceFor(id, model, free.likely)) : null;
  if (free && !held) throw new AiError('free_budget', 'The monthly cap for free clients is reached');
  // null: not known, so it stays as it was held.
  let cost: number | null = null;
  try {
    const day = await reserve(id, dailyLimit);
    if (!day) {
      cost = 0;
      throw new AiError('provider_limit', 'The daily limit of this provider is reached');
    }
    let used: AiUsage | null = null;
    try {
      return await work(makeProvider(settings, id), { signal, onUsage: (usage) => { used = usage; onUsage?.(usage); } });
    } catch (error) {
      // Turned away before it began, so it wasn't billed.
      if (error instanceof AiError && (error.code === 'busy' || error.code === 'sign_in')) cost = 0;
      throw error;
    } finally {
      if (used) {
        cost = priceFor(id, model, used);
        await record(day, id, model, used);
      }
    }
  } finally {
    if (held && cost !== null) {
      await settle(held, cost).catch((error: unknown) => logger.warn('kumi-assistant: the free budget was not settled', { error: error instanceof Error ? error.message : 'unknown' }));
    }
  }
}

/** No answer from this one, so the next may be asked. A refusal or a cut answer is an answer. */
const CAN_MOVE_ON = new Set(['busy', 'sign_in', 'failed', 'provider_limit', 'free_budget']);

/**
 * Asks the providers in turn until one answers. `signal` is the user's own:
 * when they give up, nobody else is asked. Each provider gets half of the time
 * that is left, the last one all of it.
 */
export async function askInOrder<T>(
  settings: Settings,
  ids: ProviderId[],
  work: (provider: AiProvider, options: AiCallOptions) => Promise<T>,
  signal: AbortSignal,
  totalMs: number,
  free?: FreeUse,
): Promise<Answer<T>> {
  const end = Date.now() + totalMs;
  let last: unknown = new AiError('failed', 'No provider to ask');
  for (const [i, id] of ids.entries()) {
    const left = Math.max(1000, end - Date.now());
    const share = i === ids.length - 1 ? left : Math.ceil(left / 2);
    try {
      return { value: await askOne(settings, id, work, AbortSignal.any([signal, AbortSignal.timeout(share)]), undefined, free), provider: id };
    } catch (error) {
      const code = error instanceof AiError ? error.code : 'failed';
      const status = (error as { cause?: { status?: unknown } } | null)?.cause?.status;
      logger.warn('kumi-assistant: AI request failed', { provider: id, code, ...(typeof status === 'number' ? { status } : {}) });
      // Several failed: the user hears what stopped the first choice, unless only its limit did.
      if (i === 0 || (last instanceof AiError && last.code === 'provider_limit')) last = error;
      if (signal.aborted || !CAN_MOVE_ON.has(code)) throw error;
    }
  }
  throw last;
}
