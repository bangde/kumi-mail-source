import { existsSync, readdirSync } from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { ClaudeProvider } from './claude-provider';
import type { AiProvider } from './provider';
import { TwentyClient } from './twenty';

/** off: switched off by the admin. not_set_up: on, but a key or an address is missing. */
export type CardState = 'ready' | 'not_set_up' | 'off';

const isOff = (value: string | undefined) => /^(off|false|0|no)$/i.test(value?.trim() ?? '');
const list = (value: string | undefined) => (value ?? '').split(',').map((s) => s.trim()).filter(Boolean);

/** Whether the SDK will find a sign-in: a key or token, or a profile saved by `ant auth login`. Nothing is read from it. */
function hasClaudeSignIn(): boolean {
  if (process.env.ANTHROPIC_API_KEY || process.env.ANTHROPIC_AUTH_TOKEN || process.env.ANTHROPIC_PROFILE) return true;
  const configs = path.join(process.env.ANTHROPIC_CONFIG_DIR || path.join(homedir(), '.config', 'anthropic'), 'configs');
  try {
    return existsSync(configs) && readdirSync(configs).some((name) => name.endsWith('.json'));
  } catch {
    return false;
  }
}

export function aiState(): CardState {
  if (isOff(process.env.KUMI_ASSISTANT_AI)) return 'off';
  return hasClaudeSignIn() ? 'ready' : 'not_set_up';
}

let provider: AiProvider | null = null;
/** The one place that names the AI: return another AiProvider here to replace Claude. */
export function aiProvider(): AiProvider {
  return (provider ??= new ClaudeProvider());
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
