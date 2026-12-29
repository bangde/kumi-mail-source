import { isSetUp, providersFor, type Place, type Settings } from './router';
import { TwentyClient } from './twenty';

/** off: switched off by the admin. not_set_up: on, but a key or an address is missing. */
export type CardState = 'ready' | 'not_set_up' | 'off';

/** What the panel and Settings get to know. ask and declined: allowed by the admin, but the person hasn't turned Janet on, or turned her off. */
export interface JanetStatus {
  ai: CardState | 'ask' | 'declined';
  twenty: CardState;
  /** The companies the email goes to; for someone who may use Janet. */
  to?: string[];
  /** The AI providers page; for an admin while Janet is off for the mailbox. */
  adminUrl?: string;
}

const isOff = (value: string | undefined) => /^(off|false|0|no)$/i.test(value?.trim() ?? '');
const list = (value: string | undefined) => (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/** KUMI_ASSISTANT_AI=off: no user gets the AI, whatever the AI providers page says. */
export const aiLockedOff = () => isOff(process.env.KUMI_ASSISTANT_AI);

export function aiState(settings: Settings, user: string, place: Place): CardState {
  if (aiLockedOff() || !settings.on) return 'off';
  if (providersFor(settings, user, place).length > 0) return 'ready';
  // "Not set up" is for an admin who hasn't finished; someone who may not use what is there sees no card.
  return settings.order.some((id) => settings.providers[id].inUse && isSetUp(settings, id)) || place.noThirdParty ? 'off' : 'not_set_up';
}

const DEFAULT_DAILY_LIMIT = 200;
export function dailyLimit(): number {
  const raw = process.env.KUMI_ASSISTANT_DAILY_LIMIT?.trim();
  const limit = raw ? Number(raw) : DEFAULT_DAILY_LIMIT;
  return Number.isInteger(limit) && limit >= 0 ? limit : DEFAULT_DAILY_LIMIT;
}

/**
 * The CRM key sees every contact, so the card is closed by default: only the
 * mailboxes in KUMI_ASSISTANT_TWENTY_USERS get it (comma-separated, any case;
 * `*@example.com` lets in a whole domain). The route enforces this, not just the panel.
 */
export function twentyAllowed(user: string): boolean {
  const me = user.trim().toLowerCase();
  if (!me.includes('@')) return false;
  return list(process.env.KUMI_ASSISTANT_TWENTY_USERS).some((entry) => {
    const rule = entry.toLowerCase();
    return rule.startsWith('*@') ? me.endsWith(rule.slice(1)) && rule.length > 2 : rule === me;
  });
}

export function twentyState(user: string): CardState {
  if (isOff(process.env.KUMI_ASSISTANT_TWENTY) || !twentyAllowed(user)) return 'off';
  return process.env.TWENTY_API_URL && process.env.TWENTY_API_KEY ? 'ready' : 'not_set_up';
}

export function twentyClient(): TwentyClient {
  const closed = list(process.env.TWENTY_CLOSED_STAGES);
  return new TwentyClient({
    apiUrl: process.env.TWENTY_API_URL ?? '',
    apiKey: process.env.TWENTY_API_KEY ?? '',
    // Where the user's browser opens Twenty, when the server reaches it at another address.
    appUrl: process.env.TWENTY_APP_URL || undefined,
    closedStages: closed.length > 0 ? closed : undefined,
  });
}
