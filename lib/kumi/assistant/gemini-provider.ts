import { errorText, httpError, send, type PostResult } from './http';
import { PromptedProvider, schemaInWords, type Ask } from './prompts';
import { AiError, type AiCallOptions } from './provider';

/**
 * Gemini through generateContent, which Google offers in two places with the
 * same body: the Gemini API (AI Studio keys) and Google Cloud (express-mode
 * keys, or the server sign-in in a project), the one Google points to where the Gemini API isn't offered.
 */
export interface GeminiOptions {
  name: string;
  /** What `/models/<model>:generateContent` is added to. */
  baseUrl: string;
  /** An API key; empty when `token` signs in. */
  apiKey: string;
  /** Google's server sign-in: a token for each request. */
  token?: { get: (signal?: AbortSignal) => Promise<string>; forget: () => void };
  model: string;
  fetch?: typeof fetch;
}

const MAX_TOKENS = 16_000;

/** Google's schema dialect: upper-case types, and no additionalProperties. */
function geminiSchema(schema: Record<string, unknown>): Record<string, unknown> {
  const { additionalProperties: _drop, type, properties, ...rest } = schema;
  return {
    ...rest,
    ...(typeof type === 'string' ? { type: type.toUpperCase() } : {}),
    ...(properties ? {
      properties: Object.fromEntries(Object.entries(properties as Record<string, Record<string, unknown>>).map(([key, value]) => [key, geminiSchema(value)])),
    } : {}),
  };
}

function body(ask: Ask, plain: boolean): Record<string, unknown> {
  return {
    systemInstruction: { parts: [{ text: plain && ask.schema ? schemaInWords(ask) : ask.system }] },
    contents: [{ role: 'user', parts: [{ text: ask.prompt }] }],
    generationConfig: {
      maxOutputTokens: MAX_TOKENS,
      ...(plain ? {} : { thinkingConfig: { thinkingLevel: ask.effort } }),
      ...(ask.schema ? { responseMimeType: 'application/json' } : {}),
      ...(ask.schema && !plain ? { responseSchema: geminiSchema(ask.schema) } : {}),
    },
  };
}

interface Generated {
  promptFeedback?: { blockReason?: string };
  candidates?: { finishReason?: string; content?: { parts?: { text?: string; thought?: boolean }[] } }[];
  usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number; thoughtsTokenCount?: number };
}

export class GeminiProvider extends PromptedProvider {
  readonly name: string;

  constructor(private readonly options: GeminiOptions) {
    super();
    this.name = options.name;
  }

  protected async ask(ask: Ask, options?: AiCallOptions): Promise<string> {
    let result = await this.post(body(ask, false), options);
    // Older models take no thinking level. Once more without it.
    if (result.status === 400 && /thinking|schema/i.test(errorText(result.data))) result = await this.post(body(ask, true), options);
    if (result.status < 200 || result.status > 299) throw httpError(result, this.options.apiKey);

    const { promptFeedback, candidates, usageMetadata: used } = (result.data ?? {}) as Generated;
    if (used) options?.onUsage?.({ inputTokens: used.promptTokenCount ?? 0, outputTokens: (used.candidatesTokenCount ?? 0) + (used.thoughtsTokenCount ?? 0) });
    const candidate = candidates?.[0];
    const finish = candidate?.finishReason;
    // Before any content is read: a declined or cut answer may hold part of one.
    if (finish === 'MAX_TOKENS') throw new AiError('too_long', 'The answer was cut off');
    if (promptFeedback?.blockReason || (finish && finish !== 'STOP')) {
      throw new AiError('declined', 'The AI declined this request', { detail: promptFeedback?.blockReason ?? finish });
    }
    const text = (candidate?.content?.parts ?? []).map((part) => (part.thought ? '' : part.text ?? '')).join('').trim();
    if (!text) throw new AiError('failed', 'The AI gave an empty answer', { detail: 'The answer was empty' });
    return text;
  }

  private async post(request: Record<string, unknown>, options?: AiCallOptions): Promise<PostResult> {
    const { baseUrl, model, apiKey, token, fetch: fetchFn } = this.options;
    const headers: Record<string, string> = token ? { authorization: `Bearer ${await token.get(options?.signal)}` } : { 'x-goog-api-key': apiKey };
    const result = await send(`${baseUrl}/models/${encodeURIComponent(model)}:generateContent`, { headers, body: request, signal: options?.signal }, fetchFn);
    if (result.status === 401) token?.forget();
    return result;
  }
}

/** The models the key can write text with. The Gemini API only: express mode has no list. */
export async function listGeminiModels({ baseUrl, apiKey, fetch: fetchFn }: Pick<GeminiOptions, 'baseUrl' | 'apiKey' | 'fetch'>, signal?: AbortSignal): Promise<string[]> {
  const result = await send(`${baseUrl}/models?pageSize=1000`, { headers: { 'x-goog-api-key': apiKey }, signal }, fetchFn);
  if (result.status !== 200) throw httpError(result, apiKey);
  const models = (result.data as { models?: { name?: string; supportedGenerationMethods?: string[] }[] } | null)?.models ?? [];
  return models
    .filter((m) => m.supportedGenerationMethods?.includes('generateContent'))
    .map((m) => (m.name ?? '').replace(/^models\//, ''))
    .filter(Boolean)
    .sort();
}
