// What the Kumi Assistant asks of an AI. The route only knows this interface,
// so another AI is one more class, named in catalog.ts and router.ts.

export interface AssistantMessage {
  from: string;
  to: string;
  date: string;
  text: string;
}

export interface AssistantThread {
  subject: string;
  /** Oldest first. */
  messages: AssistantMessage[];
}

export const DRAFT_TONES = ['friendly', 'formal', 'short'] as const;
export type DraftTone = (typeof DRAFT_TONES)[number];

export interface DraftRequest {
  thread: AssistantThread;
  tone: DraftTone;
  /** The signed-in user, who the reply is from. */
  replyAs: string;
  /** What the user wants to say, when they typed something. */
  instructions?: string;
}

export interface MeetingRequest {
  thread: AssistantThread;
  /** The user's IANA time zone, for times written without one. */
  timeZone: string;
}

export interface MeetingProposal {
  title: string;
  /** Wall-clock start in `timeZone`: YYYY-MM-DDTHH:MM. */
  start: string;
  durationMinutes: number;
  timeZone: string;
  location: string;
}

export interface AiCallOptions {
  signal?: AbortSignal;
  /** Called once the provider has said what the request used, also for an answer that is then refused as cut or declined. */
  onUsage?: (usage: AiUsage) => void;
}

export interface AiUsage {
  inputTokens: number;
  /** Thinking included. */
  outputTokens: number;
}

export interface AiProvider {
  readonly name: string;
  summarise(thread: AssistantThread, options?: AiCallOptions): Promise<string>;
  draft(request: DraftRequest, options?: AiCallOptions): Promise<string>;
  /** null when the thread proposes no meeting with a date and a time. */
  detectMeeting(request: MeetingRequest, options?: AiCallOptions): Promise<MeetingProposal | null>;
}

export type AiErrorCode = 'declined' | 'too_long' | 'busy' | 'sign_in' | 'provider_limit' | 'free_budget' | 'failed';

export class AiError extends Error {
  /** What the provider itself said, for the admin only: never logged, never sent to a user. */
  readonly detail: string;

  constructor(readonly code: AiErrorCode, message: string, options?: { cause?: unknown; detail?: string }) {
    super(message, options);
    this.name = 'AiError';
    this.detail = options?.detail ?? '';
  }
}
