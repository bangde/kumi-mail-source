import Anthropic from '@anthropic-ai/sdk';
import { PromptedProvider, type Ask } from './prompts';
import { AiError, type AiCallOptions } from './provider';

export { readMeeting } from './prompts';

export const DEFAULT_CLAUDE_MODEL = 'claude-opus-5-5';
const MAX_TOKENS = 16_000;

export class ClaudeProvider extends PromptedProvider {
  readonly name = 'claude';

  /** Without a client of its own the SDK finds the key or the `ant auth login` sign-in itself. */
  constructor(private readonly client: Anthropic = new Anthropic(), private readonly model: string = DEFAULT_CLAUDE_MODEL) {
    super();
  }

  protected async ask({ system, prompt, effort, schema }: Ask, options?: AiCallOptions): Promise<string> {
    let message: Anthropic.Beta.BetaMessage;
    try {
      message = await this.client.beta.messages.stream({
        model: this.model,
        max_tokens: MAX_TOKENS,
        thinking: { type: 'adaptive' },
        output_config: { effort, ...(schema ? { format: { type: 'json_schema' as const, schema } } : {}) },
        // A message a safety check declines by mistake is answered by the model Anthropic recommends instead.
        // Haiku has no such fallback.
        ...(this.model.includes('haiku') ? {} : { betas: ['server-side-fallback-2026-07-01' as const], fallbacks: 'default' as const }),
        system,
        messages: [{ role: 'user', content: prompt }],
      }, { signal: options?.signal }).finalMessage();
    } catch (error) {
      throw toAiError(error);
    }
    const { usage } = message;
    if (usage) {
      options?.onUsage?.({
        inputTokens: usage.input_tokens + (usage.cache_creation_input_tokens ?? 0) + (usage.cache_read_input_tokens ?? 0),
        outputTokens: usage.output_tokens,
      });
    }
    // Before any content is read: a declined or cut answer may hold part of one.
    const stop: string | null = message.stop_reason;
    if (stop === 'refusal') throw new AiError('declined', 'The AI declined this request');
    if (stop === 'max_tokens' || stop === 'model_context_window_exceeded') throw new AiError('too_long', 'The answer was cut off');
    if (stop === 'schema_enforcement_failed') throw new AiError('failed', 'The answer did not have the form asked for');
    const text = message.content.map((block) => (block.type === 'text' ? block.text : '')).join('').trim();
    if (!text) throw new AiError('failed', 'The AI gave an empty answer');
    return text;
  }
}

function toAiError(error: unknown): AiError {
  const detail = error instanceof Error ? error.message : '';
  if (error instanceof Anthropic.AuthenticationError || error instanceof Anthropic.PermissionDeniedError) {
    return new AiError('sign_in', 'The AI sign-in was refused', { cause: error, detail });
  }
  if (error instanceof Anthropic.RateLimitError || error instanceof Anthropic.InternalServerError) {
    return new AiError('busy', 'The AI service is busy', { cause: error, detail });
  }
  return new AiError('failed', 'The AI request failed', { cause: error, detail });
}
