import { createPrivateKey, sign } from 'node:crypto';
import { errorText, send } from './http';
import { AiError } from './provider';

/**
 * Google's sign-in for servers: a service account's key file signs a short
 * request (RFC 7523) and Google answers with a token for an hour. Google
 * advises this over an API key for anything but testing.
 */

export interface ServiceAccount {
  email: string;
  project: string;
  keyId: string;
  privateKey: string;
}

export const GOOGLE_TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/cloud-platform';
/** A token is renewed this long before it ends, so none runs out during a request. */
const EARLY_MS = 5 * 60_000;

/** A key file's content, checked; null when it isn't one. Its own token address is ignored: the key signs for Google only. */
export function readServiceAccount(raw: string): ServiceAccount | null {
  try {
    const file = JSON.parse(raw) as Record<string, unknown>;
    const { client_email: email, project_id: project, private_key_id: keyId, private_key: privateKey } = file;
    if (file.type !== 'service_account' || typeof keyId !== 'string' || typeof privateKey !== 'string') return null;
    if (typeof email !== 'string' || !/^[\w.-]+@[\w.-]+\.gserviceaccount\.com$/.test(email)) return null;
    if (typeof project !== 'string' || !/^[a-z][a-z0-9-]{4,28}[a-z0-9]$/.test(project)) return null;
    if (createPrivateKey(privateKey).asymmetricKeyType !== 'rsa') return null;
    return { email, project, keyId, privateKey };
  } catch {
    return null;
  }
}

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url');

export function signedRequest({ email, keyId, privateKey }: ServiceAccount, now = Date.now()): string {
  const iat = Math.floor(now / 1000);
  const text = `${part({ alg: 'RS256', typ: 'JWT', kid: keyId })}.${part({ iss: email, scope: SCOPE, aud: GOOGLE_TOKEN_URL, iat, exp: iat + 3600 })}`;
  return `${text}.${sign('sha256', Buffer.from(text), privateKey).toString('base64url')}`;
}

const tokens = new Map<string, { token: string; until: number }>();
const idOf = (account: ServiceAccount) => `${account.email} ${account.keyId}`;

/** For a token Google no longer takes: the next request gets a new one. */
export const forgetToken = (account: ServiceAccount) => { tokens.delete(idOf(account)); };

export async function accessToken(account: ServiceAccount, options: { signal?: AbortSignal; url?: string; fetch?: typeof fetch } = {}): Promise<string> {
  const known = tokens.get(idOf(account));
  if (known && known.until > Date.now()) return known.token;
  const { status, data } = await send(options.url ?? GOOGLE_TOKEN_URL, {
    headers: {},
    body: { grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: signedRequest(account) },
    signal: options.signal,
  }, options.fetch);
  const token = data?.access_token;
  if (status !== 200 || typeof token !== 'string' || !token) {
    const said = typeof data?.error_description === 'string' ? data.error_description.slice(0, 300) : errorText(data);
    throw new AiError(status === 429 || status >= 500 ? 'busy' : 'sign_in', 'Google refused the sign-in', { cause: { status }, detail: `Google sign-in, HTTP ${status}${said ? `: ${said}` : ''}` });
  }
  const seconds = typeof data?.expires_in === 'number' ? data.expires_in : 3600;
  tokens.set(idOf(account), { token, until: Date.now() + seconds * 1000 - EARLY_MS });
  return token;
}
