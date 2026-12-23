import { AiError, type AiErrorCode } from './provider';

export interface PostResult {
  status: number;
  data: Record<string, unknown> | null;
}

/** One JSON request to a provider. A key never follows a redirect to another host. */
export async function send(
  url: string,
  init: { headers: Record<string, string>; body?: unknown; signal?: AbortSignal },
  fetchFn: typeof fetch = fetch,
): Promise<PostResult> {
  let response: Response;
  try {
    response = await fetchFn(url, {
      method: init.body === undefined ? 'GET' : 'POST',
      headers: { ...init.headers, ...(init.body === undefined ? {} : { 'content-type': 'application/json' }) },
      ...(init.body === undefined ? {} : { body: JSON.stringify(init.body) }),
      redirect: 'error',
      cache: 'no-store',
      signal: init.signal,
    });
    return { status: response.status, data: await response.json().catch(() => null) as Record<string, unknown> | null };
  } catch (cause) {
    const reason = (cause as { cause?: { code?: unknown } } | null)?.cause?.code;
    throw new AiError('failed', 'The AI service did not answer', {
      cause,
      detail: init.signal?.aborted ? 'No answer in time' : `Could not connect${typeof reason === 'string' ? ` (${reason})` : ''}`,
    });
  }
}

/** The provider's own words about an error, in the shapes the APIs use. */
export function errorText(data: Record<string, unknown> | null): string {
  const body = Array.isArray(data) ? (data as unknown[])[0] as Record<string, unknown> : data;
  const error = body?.error as string | { message?: unknown } | undefined;
  const text = typeof error === 'string' ? error : error?.message ?? body?.message;
  return typeof text === 'string' ? text.replace(/\s+/g, ' ').trim().slice(0, 300) : '';
}

/** A non-2xx answer as an AiError. `key` is taken out of the detail, in case a provider repeats it. */
export function httpError({ status, data }: PostResult, key: string): AiError {
  const said = errorText(data);
  const code: AiErrorCode = status === 401 || status === 402 || status === 403 || /api[ _]key not valid/i.test(said)
    ? 'sign_in'
    : status === 429 || status >= 500 ? 'busy' : 'failed';
  const detail = `HTTP ${status}${said ? `: ${said}` : ''}`;
  return new AiError(code, 'The AI request failed', { cause: { status }, detail: key ? detail.split(key).join('[key]') : detail });
}
