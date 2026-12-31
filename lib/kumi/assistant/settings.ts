import { openEnvelope, sealEnvelope, sessionKey } from '@/lib/auth/envelope';
import { adminConfigDocs } from '@/lib/admin/admin-store';
import { assertWritable } from '@/lib/admin/paths';
import { CLOSED_TO_CLIENTS, PROVIDERS, PROVIDER_IDS, isProviderId, type ProviderId } from './catalog';
import { readServiceAccount } from './google-sign-in';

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
  /** Where Google Cloud works on the email: 'global', or one of its regions. Used with the server sign-in only. */
  location: string;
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
  /** Kumi wizard's id for a client. It keeps the entry up to date; here only `allowed` and its yes can be changed. */
  client?: string;
  /** false: no Janet for them, for example on a plan without her. */
  on?: boolean;
  /** The last day of the free months, YYYY-MM-DD in Bangkok. From the day after they count as paying. */
  freeUntil?: string;
  /** Requests a day for each mailbox, in place of the usual number. */
  dailyLimit?: number;
  /** The business's own yes to Janet, which its staff need first: who gave it, and on which day. */
  agreed?: Agreed;
}

export interface Agreed {
  by: string;
  on: string;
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
  /** Janet is open to the clients that Kumi wizard sent. Off until everything for them is ready. */
  clientsOn: boolean;
  /** Countries whose clients don't get Janet, whatever a provider's own list says. */
  closedCountries: string[];
  /** Requests a day for each mailbox: of a client in its free months, and of everybody else. */
  limits: { free: number; paid: number };
  /** US dollars a month that all clients in their free months may cost together; 0 for nothing. */
  freeBudget: number;
}

export interface StoredKey {
  sealed: string;
  hint: string;
  savedAt: string;
  /** The service account's address, when it is Google's server sign-in and not an API key. */
  account?: string;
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
      location: 'eu',
      countries: [...PROVIDERS[id].countries],
    }])) as Record<ProviderId, ProviderSettings>,
    companies: [],
    everyoneElse: { countries: [], allowed: [...PROVIDER_IDS] },
    checkLocation: false,
    clientsOn: false,
    closedCountries: [...CLOSED_TO_CLIENTS],
    limits: { free: 10, paid: 30 },
    freeBudget: 20,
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

const DAY = /^\d{4}-\d{2}-\d{2}$/;
export const isDay = (value: unknown): value is string => typeof value === 'string' && DAY.test(value) && !Number.isNaN(Date.parse(value)) && new Date(value).toISOString().startsWith(value);

function wholeNumber(value: unknown, usual: number, what: string): number {
  if (value === undefined) return usual;
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0 || value > 1_000_000) throw new SettingsError(`${what} must be a whole number.`);
  return value;
}

/** Null when it isn't one. */
export function readAgreed(value: unknown): Agreed | null {
  if (!isObject(value) || typeof value.by !== 'string' || !value.by.trim() || value.by.length > 200 || !isDay(value.on)) return null;
  return { by: value.by.trim(), on: value.on };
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
    const location = typeof p.location === 'string' && p.location.trim() ? p.location.trim() : base.location;
    if (!/^(global|us|eu|[a-z]+-[a-z]+\d{1,2})$/.test(location)) throw new SettingsError(`${name}: "${location}" is not a Google Cloud location such as eu or global.`);
    const baseUrl = id === 'local' && typeof p.baseUrl === 'string' && p.baseUrl.trim() ? checkLocalUrl(p.baseUrl.trim()) : '';
    providers[id] = {
      inUse: typeof p.inUse === 'boolean' ? p.inUse : base.inUse,
      model: model || base.model,
      dailyLimit,
      baseUrl,
      location,
      countries: p.countries === undefined ? base.countries : countryCodes(p.countries, name, true),
    };
  }
  const companies = (Array.isArray(raw.companies) ? raw.companies : []).slice(0, 5000).map((value, i): CompanyRule => {
    const c = isObject(value) ? value : {};
    const name = (typeof c.name === 'string' ? c.name.trim() : '').slice(0, 100) || `Company ${i + 1}`;
    const mailboxes = unique(strings(c.mailboxes).map((m) => m.toLowerCase()));
    const bad = mailboxes.find((m) => !/^(\*|[^\s@*]+)@[^\s@*]+\.[^\s@*]+$/.test(m));
    if (bad) throw new SettingsError(`${name}: "${bad}" is not an address such as ann@acme.com or *@acme.com.`);
    if (mailboxes.length === 0) throw new SettingsError(`${name}: add at least one mailbox, such as *@acme.com.`);
    if (c.freeUntil !== undefined && !isDay(c.freeUntil)) throw new SettingsError(`${name}: the last free day must be a date.`);
    const agreed = readAgreed(c.agreed);
    return {
      name, mailboxes, countries: countryCodes(c.countries, name, false), allowed: providerIds(c.allowed),
      ...(typeof c.client === 'string' && c.client ? { client: c.client } : {}),
      ...(typeof c.on === 'boolean' ? { on: c.on } : {}),
      ...(c.freeUntil === undefined ? {} : { freeUntil: c.freeUntil }),
      ...(c.dailyLimit === undefined ? {} : { dailyLimit: wholeNumber(c.dailyLimit, 0, `${name}: the requests a day`) }),
      ...(agreed ? { agreed } : {}),
    };
  });
  const limits = isObject(raw.limits) ? raw.limits : {};
  const freeBudget = raw.freeBudget ?? defaults.freeBudget;
  if (typeof freeBudget !== 'number' || !Number.isFinite(freeBudget) || freeBudget < 0 || freeBudget > 100_000) throw new SettingsError('The monthly cap for free clients must be an amount in US dollars.');
  const rest = isObject(raw.everyoneElse) ? raw.everyoneElse : null;
  return {
    on: raw.on !== false,
    order: unique([...providerIds(raw.order), ...PROVIDER_IDS]),
    providers,
    companies,
    everyoneElse: rest ? { countries: countryCodes(rest.countries, 'Everyone else', false), allowed: providerIds(rest.allowed) } : defaults.everyoneElse,
    checkLocation: raw.checkLocation === true,
    clientsOn: raw.clientsOn === true,
    closedCountries: raw.closedCountries === undefined ? defaults.closedCountries : countryCodes(raw.closedCountries, 'Not for clients', false),
    limits: { free: wholeNumber(limits.free, defaults.limits.free, 'The requests a day in the free months'), paid: wholeNumber(limits.paid, defaults.limits.paid, 'The requests a day for paying clients') },
    freeBudget,
  };
}

function parseStored(data: Buffer | null | undefined): Stored {
  if (!data) return { ...defaultSettings(), keys: {} };
  // A damaged file is an error, not the defaults: those would let email go where the admin had stopped it.
  const raw = JSON.parse(data.toString('utf-8')) as Loose;
  const keys: Stored['keys'] = {};
  for (const [id, key] of Object.entries(isObject(raw.keys) ? raw.keys : {})) {
    if (isProviderId(id) && isObject(key) && typeof key.sealed === 'string') {
      keys[id] = { sealed: key.sealed, hint: String(key.hint ?? ''), savedAt: String(key.savedAt ?? ''), ...(typeof key.account === 'string' ? { account: key.account } : {}) };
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

/** The page's rules, with the clients as Kumi wizard last sent them: one that came in meanwhile stays, and of the rest only `allowed` is the page's. */
function withClients(companies: CompanyRule[], stored: CompanyRule[]): CompanyRule[] {
  const typed = new Map(companies.filter((c) => c.client).map((c) => [c.client, c]));
  return [
    ...companies.filter((c) => !c.client),
    ...stored.filter((c) => c.client).map((c) => ({ ...c, allowed: typed.get(c.client)?.allowed ?? c.allowed })),
  ];
}

/**
 * A client from Kumi wizard, new or changed. Which providers it may use is the
 * admin's: Google Cloud, the one the Privacy page names, until changed. Its yes
 * to Janet stays as it was noted when `agreed` is left out; null takes it back.
 */
export function saveClient({ agreed, ...rule }: Omit<CompanyRule, 'allowed' | 'agreed'> & { client: string; agreed?: Agreed | null }): Promise<Stored> {
  return change((stored) => {
    const others = stored.companies.filter((c) => c.client !== rule.client);
    const taken = others.find((c) => c.mailboxes.some((m) => rule.mailboxes.some((mine) => m.slice(m.indexOf('@')) === mine.slice(1))));
    if (taken) throw new SettingsError('One of these domains already belongs to another entry.');
    const before = stored.companies.find((c) => c.client === rule.client);
    const { companies } = parseSettings({ ...stored, companies: [{ ...rule, agreed: agreed === undefined ? before?.agreed : agreed, allowed: before?.allowed ?? ['gemini-cloud'] }] });
    return { ...stored, companies: before ? stored.companies.map((c) => (c === before ? companies[0] : c)) : [...stored.companies, companies[0]] };
  });
}

/** The admin notes a client's yes that came by email, or takes it back. */
export function saveAgreed(client: string, agreed: Agreed | null): Promise<Stored> {
  return change((stored) => {
    if (!stored.companies.some((c) => c.client === client)) throw new SettingsError('That client is not here any more.');
    return { ...stored, companies: stored.companies.map(({ agreed: before, ...c }) => ({ ...c, ...(c.client === client ? agreed && { agreed } : before && { agreed: before }) })) };
  });
}

export function saveSettings(settings: AiSettings): Promise<Stored> {
  return change((stored) => {
    const keys = { ...stored.keys };
    // A key saved for one address is not sent to another.
    if (settings.providers.local.baseUrl !== stored.providers.local.baseUrl) delete keys.local;
    return { ...settings, companies: withClients(settings.companies, stored.companies), keys };
  });
}

const aad = (id: ProviderId) => Buffer.from(`kumi-ai-key:${id}`);

export function saveKey(id: ProviderId, raw: string): Promise<Stored> {
  const file = id === 'gemini-cloud' && raw.trimStart().startsWith('{') ? readServiceAccount(raw) : null;
  if (id === 'gemini-cloud' && raw.trimStart().startsWith('{') && !file) throw new SettingsError('That is not a key file of a Google service account. Choose the JSON file that Google made.');
  const key = file
    ? JSON.stringify({ type: 'service_account', project_id: file.project, private_key_id: file.keyId, private_key: file.privateKey, client_email: file.email })
    : raw.trim();
  if (!file && !/^[\x21-\x7e]{8,1000}$/.test(key)) throw new SettingsError('That does not look like a key. Copy it again, without spaces.');
  const sealed = sealEnvelope(sessionKey(), key, aad(id)).toString('base64');
  return change((stored) => ({
    ...stored,
    keys: { ...stored.keys, [id]: { sealed, hint: file ? file.keyId.slice(-4) : key.length >= 16 ? key.slice(-4) : '', savedAt: new Date().toISOString(), ...(file ? { account: file.email } : {}) } },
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
