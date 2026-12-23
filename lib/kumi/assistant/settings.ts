import { openEnvelope, sealEnvelope, sessionKey } from '@/lib/auth/envelope';
import { adminConfigDocs } from '@/lib/admin/admin-store';
import { assertWritable } from '@/lib/admin/paths';
import { PROVIDERS, PROVIDER_IDS, isProviderId, type ProviderId } from './catalog';

/**
 * What the admin set on the AI providers page: kumi-ai.json among the admin's
 * own config files (owner-only). Keys are sealed with the session secret and
 * leave this module only through providerKey(), for the server to use; the
 * page is told that there is a key and its last four characters.
 */

const FILE = 'kumi-ai.json';

export interface ProviderSettings {
  /** Whether users' email may go to it. Off, the admin can still test and compare it. */
  inUse: boolean;
  model: string;
  /** Requests a day for everyone together; 0 for no limit. */
  dailyLimit: number;
  /** The local model's address. */
  baseUrl: string;
  /** ISO codes of the countries it may be used from; '*' for anywhere. */
  countries: string[];
}

export interface CompanyRule {
  name: string;
  /** Mailboxes it applies to: `ann@acme.com`, or `*@acme.com` for a whole domain. */
  mailboxes: string[];
  /** Every country the company is registered in, run from or majority-owned from. */
  countries: string[];
  allowed: ProviderId[];
}

export interface AiSettings {
  /** The switch for all users. KUMI_ASSISTANT_AI=off is stronger. */
  on: boolean;
  /** First choice first; the ones after it step in when it can't be used. */
  order: ProviderId[];
  providers: Record<ProviderId, ProviderSettings>;
  /** The first rule that names the mailbox counts. */
  companies: CompanyRule[];
  /** Mailboxes no rule names. */
  everyoneElse: { countries: string[]; allowed: ProviderId[] };
  /** Also check the country the user is in, as Cloudflare reports it. */
  checkLocation: boolean;
}

export interface StoredKey {
  sealed: string;
  hint: string;
  savedAt: string;
}

interface Stored extends AiSettings {
  keys: Partial<Record<ProviderId, StoredKey>>;
}

/** Without a saved file: Claude alone, as before this page existed. */
export function defaultSettings(): AiSettings {
  return {
    on: true,
    order: [...PROVIDER_IDS],
    providers: Object.fromEntries(PROVIDER_IDS.map((id) => [id, {
      inUse: id === 'claude',
      model: PROVIDERS[id].models[0]?.id ?? '',
      dailyLimit: 0,
      baseUrl: '',
      countries: [...PROVIDERS[id].countries],
    }])) as Record<ProviderId, ProviderSettings>,
    companies: [],
    everyoneElse: { countries: [], allowed: [...PROVIDER_IDS] },
    checkLocation: false,
  };
}

export class SettingsError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SettingsError';
  }
}

type Loose = Record<string, unknown>;
const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value);
const strings = (value: unknown): string[] => (Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string').map((v) => v.trim()).filter(Boolean) : []);
const unique = <T>(values: T[]): T[] => [...new Set(values)];

function countryCodes(value: unknown, where: string, anywhere: boolean): string[] {
  const codes = unique(strings(value).map((code) => code.toUpperCase()));
  const bad = codes.find((code) => !/^[A-Z]{2}$/.test(code) && !(anywhere && code === '*'));
  if (bad) throw new SettingsError(`${where}: "${bad}" is not a two-letter country code such as TH or HK.`);
  return codes;
}

const providerIds = (value: unknown): ProviderId[] => unique(strings(value).filter(isProviderId));

/** Where a local model may be: any http(s) address but the cloud metadata ones. */
export function checkLocalUrl(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SettingsError('The local model\'s address is not a web address, such as http://192.168.1.20:11434/v1.');
  }
  const host = url.hostname.toLowerCase();
  if ((url.protocol !== 'http:' && url.protocol !== 'https:') || url.username || url.password || url.search || url.hash) {
    throw new SettingsError('The local model\'s address must be a plain http or https address.');
  }
  if (/^169\.254\./.test(host) || /^\[(fe80|fd00:ec2|::ffff:a9fe)/.test(host) || host === 'metadata.google.internal') {
    throw new SettingsError('That address can\'t be used for a local model.');
  }
  return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
}

/** Settings from the page or the file, every field checked. Throws SettingsError with a sentence for the admin. */
export function parseSettings(raw: unknown): AiSettings {
  if (!isObject(raw)) throw new SettingsError('The settings can\'t be read.');
  const defaults = defaultSettings();
  const providers = {} as Record<ProviderId, ProviderSettings>;
  const given = isObject(raw.providers) ? raw.providers : {};
  for (const id of PROVIDER_IDS) {
    const p = isObject(given[id]) ? given[id] : {};
    const base = defaults.providers[id];
    const { name } = PROVIDERS[id];
    const model = typeof p.model === 'string' ? p.model.trim() : base.model;
    if (model && !/^[\w.:/@+-]{1,200}$/.test(model)) throw new SettingsError(`${name}: that is not a model name.`);
    const dailyLimit = p.dailyLimit ?? base.dailyLimit;
    if (typeof dailyLimit !== 'number' || !Number.isInteger(dailyLimit) || dailyLimit < 0 || dailyLimit > 1_000_000) {
      throw new SettingsError(`${name}: the daily limit must be a whole number, or 0 for none.`);
    }
    const baseUrl = id === 'local' && typeof p.baseUrl === 'string' && p.baseUrl.trim() ? checkLocalUrl(p.baseUrl.trim()) : '';
    providers[id] = {
      inUse: typeof p.inUse === 'boolean' ? p.inUse : base.inUse,
      model: model || base.model,
      dailyLimit,
      baseUrl,
      countries: p.countries === undefined ? base.countries : countryCodes(p.countries, name, true),
    };
  }
  const companies = (Array.isArray(raw.companies) ? raw.companies : []).slice(0, 200).map((value, i): CompanyRule => {
    const c = isObject(value) ? value : {};
    const name = (typeof c.name === 'string' ? c.name.trim() : '').slice(0, 100) || `Company ${i + 1}`;
    const mailboxes = unique(strings(c.mailboxes).map((m) => m.toLowerCase()));
    const bad = mailboxes.find((m) => !/^(\*|[^\s@*]+)@[^\s@*]+\.[^\s@*]+$/.test(m));
    if (bad) throw new SettingsError(`${name}: "${bad}" is not an address such as ann@acme.com or *@acme.com.`);
    if (mailboxes.length === 0) throw new SettingsError(`${name}: add at least one mailbox, such as *@acme.com.`);
    return { name, mailboxes, countries: countryCodes(c.countries, name, false), allowed: providerIds(c.allowed) };
  });
  const rest = isObject(raw.everyoneElse) ? raw.everyoneElse : null;
  return {
    on: raw.on !== false,
    order: unique([...providerIds(raw.order), ...PROVIDER_IDS]),
    providers,
    companies,
    everyoneElse: rest ? { countries: countryCodes(rest.countries, 'Everyone else', false), allowed: providerIds(rest.allowed) } : defaults.everyoneElse,
    checkLocation: raw.checkLocation === true,
  };
}

function parseStored(data: Buffer | null | undefined): Stored {
  if (!data) return { ...defaultSettings(), keys: {} };
  // A damaged file is an error, not the defaults: those would let email go where the admin had stopped it.
  const raw = JSON.parse(data.toString('utf-8')) as Loose;
  const keys: Stored['keys'] = {};
  for (const [id, key] of Object.entries(isObject(raw.keys) ? raw.keys : {})) {
    if (isProviderId(id) && isObject(key) && typeof key.sealed === 'string') {
      keys[id] = { sealed: key.sealed, hint: String(key.hint ?? ''), savedAt: String(key.savedAt ?? '') };
    }
  }
  return { ...parseSettings(raw), keys };
}

export async function readSettings(): Promise<Stored> {
  return parseStored((await adminConfigDocs().get(FILE))?.data);
}

async function change(fn: (stored: Stored) => Stored): Promise<Stored> {
  assertWritable('change the AI providers');
  let next!: Stored;
  await adminConfigDocs().update(FILE, (current) => {
    next = fn(parseStored(current));
    return JSON.stringify(next, null, 2);
  });
  return next;
}

export function saveSettings(settings: AiSettings): Promise<Stored> {
  return change((stored) => {
    const keys = { ...stored.keys };
    // A key saved for one address is not sent to another.
    if (settings.providers.local.baseUrl !== stored.providers.local.baseUrl) delete keys.local;
    return { ...settings, keys };
  });
}

const aad = (id: ProviderId) => Buffer.from(`kumi-ai-key:${id}`);

export function saveKey(id: ProviderId, raw: string): Promise<Stored> {
  const key = raw.trim();
  if (!/^[\x21-\x7e]{8,1000}$/.test(key)) throw new SettingsError('That does not look like a key. Copy it again, without spaces.');
  const sealed = sealEnvelope(sessionKey(), key, aad(id)).toString('base64');
  return change((stored) => ({
    ...stored,
    keys: { ...stored.keys, [id]: { sealed, hint: key.length >= 16 ? key.slice(-4) : '', savedAt: new Date().toISOString() } },
  }));
}

export function deleteKey(id: ProviderId): Promise<Stored> {
  return change((stored) => {
    const { [id]: _gone, ...keys } = stored.keys;
    return { ...stored, keys };
  });
}

/** The saved key, null without one, 'unreadable' when the session secret has changed since. */
export function openKey(stored: StoredKey | undefined, id: ProviderId): { key: string } | null | 'unreadable' {
  if (!stored) return null;
  try {
    return { key: openEnvelope(sessionKey(), Buffer.from(stored.sealed, 'base64'), aad(id)) };
  } catch {
    return 'unreadable';
  }
}
