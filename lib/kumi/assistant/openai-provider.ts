import { errorText, httpError, send, type PostResult } from './http';
import { PromptedProvider, schemaInWords, type Ask } from './prompts';
import { AiError, type AiCallOptions } from './provider';

/**
 * Everything that speaks OpenAI's Chat Completions: OpenAI itself, Grok,
 * DeepSeek, and the servers people run local models with (Ollama, LM Studio,
 * vLLM). They differ in how thinking is set and in how firmly an answer can
 * be held to a schema.
 */
export type OpenAiDialect = 'openai' | 'grok' | 'deepseek' | 'local';

export interface OpenAiOptions {
  dialect: OpenAiDialect;
  /** Up to and including the version, without a slash at the end. */
  baseUrl: string;
  apiKey: string;
  model: string;
  fetch?: typeof fetch;
}

const MAX_TOKENS = 16_000;

function body({ dialect, model }: OpenAiOptions, ask: Ask, plain: boolean): Record<string, unknown> {
  // DeepSeek has no schemas, only "some JSON"; the schema goes in the prompt.
  const inWords = ask.schema && (plain || dialect === 'deepseek');
  const request: Record<string, unknown> = {
    model,
    messages: [{ role: 'system', content: inWords ? schemaInWords(ask) : ask.system }, { role: 'user', content: ask.prompt }],
    [dialect === 'openai' || dialect === 'grok' ? 'max_completion_tokens' : 'max_tokens']: MAX_TOKENS,
  };
  if (dialect === 'openai') request.store = false;
  if (plain) return request;
  if (dialect === 'openai' || dialect === 'grok') request.reasoning_effort = ask.effort;
  if (dialect === 'deepseek') {
    if (ask.effort === 'low') request.thinking = { type: 'disabled' };
    else request.reasoning_effort = 'low';
  }
  if (ask.schema) {
    request.response_format = dialect === 'deepseek'
      ? { type: 'json_object' }
      : { type: 'json_schema', json_schema: { name: 'answer', strict: true, schema: ask.schema } };
  }
  return request;
}

interface Completion {
  choices?: { finish_reason?: string | null; message?: { content?: string | null; refusal?: string | null } }[];
  usage?: { prompt_tokens?: number; completion_tokens?: number };
}

export class OpenAiProvider extends PromptedProvider {
  readonly name: string;

  constructor(private readonly options: OpenAiOptions) {
    super();
    this.name = options.dialect;
  }

  protected async ask(ask: Ask, options?: AiCallOptions): Promise<string> {
    let result = await this.post(body(this.options, ask, false), options);
    // Not every model takes a thinking setting or a schema. Once more without them.
    if (isSettingRefused(result)) result = await this.post(body(this.options, ask, true), options);
    if (result.status < 200 || result.status > 299) throw httpError(result, this.options.apiKey);

    const { choices, usage } = (result.data ?? {}) as Completion;
    if (usage) options?.onUsage?.({ inputTokens: usage.prompt_tokens ?? 0, outputTokens: usage.completion_tokens ?? 0 });
    const choice = choices?.[0];
    // Before any content is read: a declined or cut answer may hold part of one.
    if (choice?.message?.refusal || choice?.finish_reason === 'content_filter') throw new AiError('declined', 'The AI declined this request');
    if (choice?.finish_reason === 'length') throw new AiError('too_long', 'The answer was cut off');
    if (choice?.finish_reason === 'insufficient_system_resource' || choice?.finish_reason === 'aborted') {
      throw new AiError('busy', 'The AI service is busy', { detail: 'The provider broke off the answer' });
    }
    // Some local models write their thinking into the answer.
    const text = (choice?.message?.content ?? '').replace(/^\s*<think>[\s\S]*?<\/think>/i, '').trim();
    if (!text) throw new AiError('failed', 'The AI gave an empty answer', { detail: 'The answer was empty' });
    return text;
  }

  private post(request: Record<string, unknown>, options?: AiCallOptions): Promise<PostResult> {
    return send(`${this.options.baseUrl}/chat/completions`, { headers: bearer(this.options.apiKey), body: request, signal: options?.signal }, this.options.fetch);
  }
}

function isSettingRefused(result: PostResult): boolean {
  return (result.status === 400 || result.status === 422)
    && /reason|thinking|effort|response_format|schema|json|store|unsupported|unknown|unrecognized/i.test(errorText(result.data));
}

const bearer = (apiKey: string): Record<string, string> => (apiKey ? { authorization: `Bearer ${apiKey}` } : {});

/** The model names the key can use. */
export async function listOpenAiModels({ baseUrl, apiKey, fetch: fetchFn }: Pick<OpenAiOptions, 'baseUrl' | 'apiKey' | 'fetch'>, signal?: AbortSignal): Promise<string[]> {
  const result = await send(`${baseUrl}/models`, { headers: bearer(apiKey), signal }, fetchFn);
  if (result.status !== 200) throw httpError(result, apiKey);
  const data = (result.data as { data?: { id?: unknown }[] } | null)?.data ?? [];
  return data.map((m) => m.id).filter((id): id is string => typeof id === 'string').sort();
}
