import { describe, expect, it, vi } from 'vitest';
import { GeminiProvider } from '../gemini-provider';
import { OpenAiProvider, type OpenAiDialect } from '../openai-provider';
import type { AssistantThread } from '../provider';

const KEY = 'sk-secret-1234567890';
const thread: AssistantThread = { subject: 'Hi', messages: [{ from: 'a@b.co', to: 'c@d.co', date: '2026-12-01', text: 'Meet at 3?' }] };
const found = { found: true, title: 'Call', start: '2027-01-13T15:00', durationMinutes: 30, timeZone: 'Asia/Bangkok', location: '' };
type Reply = [status: number, body: unknown];

function fake(...replies: Reply[]) {
  const fetchFn = vi.fn<typeof fetch>(async () => {
    const [status, body] = replies.length > 1 ? replies.shift()! : replies[0];
    return new Response(JSON.stringify(body), { status });
  });
  return { fetchFn, sent: (i = 0) => JSON.parse(String(fetchFn.mock.calls[i][1]!.body)), init: (i = 0) => fetchFn.mock.calls[i][1]! };
}
const chat = (content: string, finish = 'stop'): Reply => [200, { choices: [{ finish_reason: finish, message: { content } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }];
const gen = (text: string, finishReason = 'STOP'): Reply => [200, { candidates: [{ finishReason, content: { parts: [{ text: 'hm', thought: true }, { text }] } }], usageMetadata: { promptTokenCount: 10, candidatesTokenCount: 5, thoughtsTokenCount: 2 } }];
const openai = (fetchFn: typeof fetch, dialect: OpenAiDialect = 'openai') => new OpenAiProvider({ dialect, baseUrl: 'https://ai.test/v1', apiKey: KEY, model: 'm', fetch: fetchFn });
const gemini = (fetchFn: typeof fetch) => new GeminiProvider({ name: 'gemini', baseUrl: 'https://g.test/v1', apiKey: KEY, model: 'm', fetch: fetchFn });

describe('OpenAI-style providers', () => {
  it('sends the key in a header, never follows a redirect, and reports usage', async () => {
    const { fetchFn, init, sent } = fake(chat('Short'));
    const onUsage = vi.fn();
    expect(await openai(fetchFn).summarise(thread, { onUsage })).toBe('Short');
    expect(fetchFn.mock.calls[0][0]).toBe('https://ai.test/v1/chat/completions');
    expect(init().headers).toMatchObject({ authorization: `Bearer ${KEY}` });
    expect(init().redirect).toBe('error');
    expect(sent()).toMatchObject({ model: 'm', store: false });
    expect(onUsage).toHaveBeenCalledWith({ inputTokens: 10, outputTokens: 5 });
  });
  it.each(['openai', 'grok', 'deepseek', 'local'] as const)('reads a meeting from %s', async (dialect) => {
    const { fetchFn, sent } = fake(chat('```json\n' + JSON.stringify(found) + '\n```'));
    expect(await openai(fetchFn, dialect).detectMeeting({ thread, timeZone: 'Asia/Bangkok' })).toMatchObject({ title: 'Call', start: '2027-01-13T15:00' });
    expect(sent().response_format.type).toBe(dialect === 'deepseek' ? 'json_object' : 'json_schema');
  });
  it('asks once more, plainly, when a model refuses a setting', async () => {
    const { fetchFn, sent } = fake([400, { error: { message: 'Unsupported parameter: reasoning_effort' } }], chat('Short'));
    expect(await openai(fetchFn).summarise(thread)).toBe('Short');
    expect(sent(1)).not.toHaveProperty('reasoning_effort');
    expect(fetchFn).toHaveBeenCalledTimes(2);
  });
  it('drops the thinking a local model writes into its answer', async () => {
    expect(await openai(fake(chat('<think>hm\nhm</think>\nShort')).fetchFn, 'local').summarise(thread)).toBe('Short');
  });
  it.each([
    [[401, { error: { message: `Bad key ${KEY}` } }], 'sign_in'],
    [[429, {}], 'busy'],
    [[404, { error: 'no such model' }], 'failed'],
    [chat('half', 'length'), 'too_long'],
    [chat('part', 'content_filter'), 'declined'],
    [chat(''), 'failed'],
  ] as [Reply, string][])('turns %j into a code, without the key', async (reply, code) => {
    const error = await openai(fake(reply).fetchFn).summarise(thread).catch((e: unknown) => e);
    expect(error).toMatchObject({ code });
    expect(JSON.stringify(error) + String((error as { detail?: string }).detail)).not.toContain(KEY);
  });
});

describe('Gemini', () => {
  it('leaves thoughts out of the answer and counts them as output', async () => {
    const { fetchFn, init } = fake(gen('Short'));
    const onUsage = vi.fn();
    expect(await gemini(fetchFn).summarise(thread, { onUsage })).toBe('Short');
    expect(fetchFn.mock.calls[0][0]).toBe('https://g.test/v1/models/m:generateContent');
    expect(init().headers).toMatchObject({ 'x-goog-api-key': KEY });
    expect(onUsage).toHaveBeenCalledWith({ inputTokens: 10, outputTokens: 7 });
  });
  it('asks for a meeting in Google\'s schema', async () => {
    const { fetchFn, sent } = fake(gen(JSON.stringify(found)));
    expect(await gemini(fetchFn).detectMeeting({ thread, timeZone: 'Asia/Bangkok' })).toMatchObject({ title: 'Call' });
    expect(sent().generationConfig.responseSchema.type).toBe('OBJECT');
    expect(JSON.stringify(sent())).not.toContain('additionalProperties');
  });
  it.each([
    [[400, { error: { message: 'API key not valid. Please pass a valid API key.' } }], 'sign_in'],
    [[200, { promptFeedback: { blockReason: 'SAFETY' } }], 'declined'],
    [gen('part', 'SAFETY'), 'declined'],
    [gen('half', 'MAX_TOKENS'), 'too_long'],
  ] as [Reply, string][])('turns %j into a code', async (reply, code) => {
    await expect(gemini(fake(reply).fetchFn).summarise(thread)).rejects.toMatchObject({ code });
  });
});
