import { adminStateDocs } from '@/lib/admin/admin-store';
import { PROVIDERS, type ProviderId } from './catalog';

/**
 * Whether the person in a mailbox turned Janet on: kumi-ai-consent.json in the
 * admin state. The admin allows a mailbox, the person decides. A yes names the
 * companies that get the email, so another company asks again.
 */

const FILE = 'kumi-ai-consent.json';

export interface Choice {
  on: boolean;
  /** The companies the person said yes to, as PROVIDERS' `sentTo`. */
  to: string[];
  /** The person confirmed that they are 18 or over, as Google's terms ask. */
  adult?: boolean;
  at: string;
}
type Choices = Record<string, Choice>;

/** The companies that may get a user's email, first choice first. Empty when it stays on the own network. */
export const companiesOf = (ids: ProviderId[]): string[] => [...new Set(ids.map((id) => PROVIDERS[id].sentTo).filter(Boolean))];

const keyOf = (serverUrl: string, user: string) => `${serverUrl.replace(/\/+$/, '')} ${user.trim().toLowerCase()}`;

/** A file that can't be read is nobody's yes: everyone is asked again. */
function parse(data: Buffer | null | undefined): Choices {
  try {
    const all = data ? JSON.parse(data.toString('utf-8')) as unknown : {};
    return all && typeof all === 'object' && !Array.isArray(all) ? all as Choices : {};
  } catch {
    return {};
  }
}

const own = (all: Choices, key: string): Choice | null => (Object.hasOwn(all, key) ? all[key] : null);

export async function readChoice(serverUrl: string, user: string): Promise<Choice | null> {
  return own(parse((await adminStateDocs().get(FILE))?.data), keyOf(serverUrl, user));
}

/** ready: 18 or over, and said yes to every company in `to`. ask: not asked yet, or not about all of it. */
export function choiceState(choice: Choice | null, to: string[]): 'ready' | 'ask' | 'declined' {
  if (!choice) return 'ask';
  if (choice.on !== true) return 'declined';
  return choice.adult === true && Array.isArray(choice.to) && to.every((name) => choice.to.includes(name)) ? 'ready' : 'ask';
}

/** A yes is only for someone who confirmed that they are 18 or over: the caller checks. */
export async function saveChoice(serverUrl: string, user: string, on: boolean, to: string[]): Promise<Choice> {
  const key = keyOf(serverUrl, user);
  let next!: Choice;
  await adminStateDocs().update(FILE, (current) => {
    const all = parse(current);
    const before = own(all, key);
    // A yes adds to an earlier yes; a no ends it.
    const kept = on && before?.on === true && Array.isArray(before.to) ? before.to : [];
    next = { on, to: on ? [...new Set([...kept, ...to])] : [], ...(on ? { adult: true } : {}), at: new Date().toISOString() };
    return JSON.stringify({ ...all, [key]: next }, null, 2);
  });
  return next;
}
