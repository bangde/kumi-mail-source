import type { ProviderId } from '@/lib/kumi/assistant/catalog';
import type { MeetingProposal } from '@/lib/kumi/assistant/provider';
import type { AiSettings } from '@/lib/kumi/assistant/settings';
import type { KeyState } from '@/lib/kumi/assistant/router';
import type { UsageSummary } from '@/lib/kumi/assistant/usage';

/** What GET /api/admin/kumi-ai answers. */
export interface AiView {
  settings: AiSettings;
  keys: Record<ProviderId, { state: KeyState; ready: boolean; hint?: string; savedAt?: string }>;
  usage: Record<ProviderId, UsageSummary>;
  /** KUMI_ASSISTANT_AI=off on the server. */
  lockedOff: boolean;
  noThirdParty: boolean;
  readOnly: boolean;
  /** The admin's own country as Cloudflare reports it. */
  country: string | null;
  /** AI requests a day for each user. */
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
