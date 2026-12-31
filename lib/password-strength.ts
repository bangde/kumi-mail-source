/**
 * How hard a password is to guess, in plain steps, and a good one on request.
 * The mail server still has the last word.
 */
const USUAL = /pass(?:word|wort)?|welcome|admin|letmein|login|secret|qwerty|qwertz|azerty|asdf(?:gh)?|zxcv(?:bn)?|iloveyou|sunshine|princess|dragon|monkey|football|summer|winter|google|email|office|company|business|kumi|mail/gi;
const ROWS = ['abcdefghijklmnopqrstuvwxyz', '01234567890', '09876543210'];
/** Nothing longer is judged in full: the rest can only make it stronger. */
const JUDGED = 200;

export const MIN_PASSWORD_LENGTH = 8;
export type PasswordStrength = 'weak' | 'medium' | 'strong';

/** What each part adds, in bits. A part that people or programs try first adds next to nothing. */
function bits(password: string, own: readonly string[]): number {
  // "P@ssw0rd" is read as "Password".
  let text = password
    .replace(/(?<=\p{L})[@4]|[@4](?=\p{L})/gu, 'a')
    .replace(/(?<=\p{L})0(?=\p{L})/gu, 'o')
    .replace(/(?<=\p{L})[$5]/gu, 's');
  let sum = 0;
  const take = (pattern: RegExp, worth: number) => {
    text = text.replace(pattern, () => { sum += worth; return '\n'; });
  };
  for (const word of own) {
    if (word.length > 3) take(new RegExp(word.replace(/[^\p{L}\p{N}]/gu, '\\$&'), 'gi'), 1);
  }
  take(USUAL, 4);
  take(/(.)\1{2,}/gu, 4);
  take(/(.{2,})\1+/gu, 8);
  for (const row of ROWS) {
    for (let length = row.length; length > 2; length--) {
      for (let start = 0; start + length <= row.length; start++) {
        const run = row.slice(start, start + length);
        if (text.toLowerCase().includes(run)) take(new RegExp(run, 'gi'), 4);
      }
    }
  }
  take(/(?:19|20)\d\d/g, 6);
  // Letters in a row are most likely a word or a name; between numbers they are not.
  for (const run of text.match(/\p{L}+|\p{N}+|[^\p{L}\p{N}\n]/gu) ?? []) {
    if (/\p{L}/u.test(run)) {
      const mixed = /\p{L}\p{Lu}/u.test(run) && /\p{Ll}/u.test(run);
      sum += run.length < 4 ? run.length * 4.5 : 4 + run.length * 1.6 + (mixed ? 4 : 0);
    } else {
      sum += /\p{N}/u.test(run) ? run.length * 3.3 : 2;
    }
  }
  return sum;
}

/** Null while nothing is typed. `own`: words that are easy to guess for this person, such as parts of their address. */
export function passwordStrength(password: string, own: readonly string[] = []): PasswordStrength | null {
  if (!password) return null;
  const worth = bits(password.slice(0, JUDGED), own);
  if (password.length < MIN_PASSWORD_LENGTH || worth < 34) return 'weak';
  return worth < 50 ? 'medium' : 'strong';
}

/** Four groups of four, without signs that look alike, so that it can be read out or written down. */
export function makePassword(): string {
  const signs = 'abcdefghjkmnpqrstuvwxyz23456789';
  const all: string[] = [];
  while (all.length < 16) {
    // 248 is 8 x 31: a byte above it would make some signs more likely than others.
    for (const byte of crypto.getRandomValues(new Uint8Array(32))) {
      if (byte < 248 && all.length < 16) all.push(signs[byte % signs.length]);
    }
  }
  const made = all.join('').replace(/.{4}(?=.)/g, '$&-');
  return passwordStrength(made) === 'strong' ? made : makePassword();
}
