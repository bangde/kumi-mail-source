import type { ProviderId } from '@/lib/kumi/assistant/catalog';
import type { MeetingProposal } from '@/lib/kumi/assistant/provider';
import type { AiSettings } from '@/lib/kumi/assistant/settings';
import type { KeyState } from '@/lib/kumi/assistant/router';
import type { UsageSummary } from '@/lib/kumi/assistant/usage';

/** What GET /api/admin/kumi-ai answers. */
export interface AiView {
  settings: AiSettings;
  keys: Record<ProviderId, { state: KeyState; ready: boolean; hint?: string; savedAt?: string; account?: string }>;
  usage: Record<ProviderId, UsageSummary>;
  /** US dollars this month by clients in their free months; null when it can't be read. */
  freeSpent: number | null;
  /** KUMI_ASSISTANT_AI=off on the server. */
  lockedOff: boolean;
  noThirdParty: boolean;
  readOnly: boolean;
  /** The admin's own country as Cloudflare reports it. */
  country: string | null;
  /** The most AI requests a day a mailbox can get. */
  userLimit: number;
}

export interface TryAnswer {
  ok: boolean;
  text?: string;
  meeting?: MeetingProposal | null;
  code?: string;
  detail?: string;
  model?: string;
  ms?: number;
  inputTokens?: number;
  outputTokens?: number;
  cost?: number | null;
}

/** Why a provider can't be used or didn't answer, for the admin. */
export const WHY: Record<string, string> = {
  not_in_use: 'Not switched on for email.',
  not_set_up: 'Not set up yet.',
  clients_closed: 'Janet is not open to clients yet.',
  company_off: 'This client\'s plan has no Janet.',
  no_yes: 'This client has not said yes to Janet yet.',
  client_country: 'Janet is closed to clients from one of its countries.',
  test_key: 'Clients need Google\'s server sign-in. An API key is for testing only.',
  no_country: 'No country is known for this client, so its rules can\'t be checked.',
  free_budget: 'The monthly cap for free clients is reached.',
  company: 'This company may not use it.',
  company_country: 'Its country rules do not cover this company.',
  location: 'Its country rules do not cover this location, or the location is unknown.',
  third_party: 'This server is set to contact no outside services.',
  sign_in: 'The provider refused the key, or the account has no credit.',
  busy: 'The provider is busy or its rate limit is reached.',
  provider_limit: 'Its daily limit is reached.',
  declined: 'The provider declined this email.',
  too_long: 'The answer was cut off.',
  failed: 'It gave no usable answer.',
};

export function money(value: number | null | undefined): string {
  if (value === null || value === undefined) return 'price unknown';
  if (value === 0) return '$0';
  return value < 0.01 ? `$${value.toFixed(5)}` : `$${value.toFixed(2)}`;
}
