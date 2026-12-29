/**
 * Kumi Mail: warning signs of a scam in one open email. Plain rules in the
 * browser: no AI, no request, nothing leaves the reader. It never says that a
 * message is safe, only what stands out.
 *
 * A warning that shows on ordinary newsletters and invoices is soon ignored, so
 * a sign that ordinary mail has too (a reply address elsewhere, a tracked link)
 * weighs 1 and shows only beside another; one that ordinary mail hardly ever has
 * weighs 2 and shows alone.
 */

import type { Email } from '@/lib/jmap/types';
import { parseHtmlSafely } from '@/lib/email-text';
import { getRenderableHtmlBody, getShownText } from '@/lib/email-body-selection';
import { toAsciiDomain, toUnicodeDomain } from '@/lib/idn';
import { getRootDomain } from '@/lib/root-domain';
import { senderCheckFailed } from '@/lib/sender-doubt';
import { BRANDS, FREE_MAIL, LINK_TRACKERS, SENDS_FOR_OTHERS } from './known-domains';

export type ScamSignId =
  | 'lookalike' | 'lookalike_reply' | 'name_address' | 'name_brand' | 'reply_elsewhere' | 'sender_check'
  | 'link_other' | 'link_lookalike' | 'link_hidden' | 'link_number'
  | 'file_program' | 'file_page'
  | 'bank_change' | 'asks_code' | 'gift_card' | 'account_threat' | 'dont_call';

export interface ScamSign {
  id: ScamSignId;
  weight: 1 | 2;
  /** What the sentence names: addresses, a file. */
  values: Record<string, string>;
}

export interface ScamContext {
  /** Domains of the user's own organisation. */
  ownDomains: readonly string[];
  /** Addresses in the user's contacts, lowercased. */
  knownAddresses: ReadonlySet<string>;
}

type CheckedEmail = Pick<Email, 'from' | 'replyTo' | 'attachments' | 'headers' | 'keywords' | 'authenticationResults' | 'subject'
  | 'htmlBody' | 'textBody' | 'bodyValues'>;

/** From this weight on the reader shows the warning. */
const SHOW_FROM = 2;
const MAX_HTML = 400_000;
const MAX_TEXT = 20_000;
const MAX_LINKS = 400;

const domainOf = (address: string | undefined) => (address ?? '').split('@').pop()!.trim().toLowerCase();
function rootOf(domain: string): string {
  const ascii = toAsciiDomain(domain);
  return ascii ? getRootDomain(ascii).toLowerCase() : '';
}

// Letters of other alphabets that are drawn like a Latin one.
const DRAWN_LIKE: Record<string, string> = {
  а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', у: 'y', і: 'i', ј: 'j', ѕ: 's', һ: 'h', ԁ: 'd', ɡ: 'g', ο: 'o', α: 'a', ν: 'v', ı: 'i',
};
/** The name part of a domain as the eye reads it: harb0ur and harbour are the same. */
function drawn(root: string): string {
  return toUnicodeDomain(root).split('.')[0]
    .normalize('NFD').replace(/\p{M}/gu, '')
    .replace(/[^\p{ASCII}]/gu, (c) => DRAWN_LIKE[c] ?? c)
    .replace(/rn/g, 'm').replace(/vv/g, 'w')
    .replace(/0/g, 'o').replace(/[1i|]/g, 'l').replace(/3/g, 'e').replace(/5/g, 's');
}

/** One letter added, left out, changed, or two swapped. */
function oneLetterApart(a: string, b: string): boolean {
  if (a === b || Math.abs(a.length - b.length) > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.length > b.length ? a.slice(i + 1) === b.slice(i) : b.slice(i + 1) === a.slice(i);
  return a.slice(i + 1) === b.slice(i + 1)
    || (a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2));
}

/** The known domain `root` is made to look like, or null. */
export function lookalikeOf(root: string, known: ReadonlySet<string>, loose: boolean): string | null {
  if (!root || known.has(root)) return null;
  const label = root.split('.')[0];
  const seen = drawn(root);
  let near: string | null = null;
  for (const other of known) {
    const otherLabel = other.split('.')[0];
    // The same name under another ending is often the same company.
    if (otherLabel.length < 4 || otherLabel === label) continue;
    // Short words are often near each other (mail, mall): there only a digit in place of a letter counts.
    if (otherLabel.length < 5 && !/\d/.test(label)) continue;
    if (drawn(other) === seen) return other;
    if (loose && !near && Math.min(label.length, otherLabel.length) >= 7 && oneLetterApart(label, otherLabel)) near = other;
  }
  return near;
}

const PROGRAM = /\.(?:exe|scr|com|pif|bat|cmd|js|jse|vbs|vbe|wsf|hta|lnk|msi|ps1|jar|iso|img|apk)$/i;
const WEB_PAGE = /\.(?:html?|shtml|svg)$/i;

/** Mail to a list or a newsletter, by the headers such mail has. */
function isListMail(email: CheckedEmail): boolean {
  return Object.keys(email.headers ?? {}).some((name) => /^list-(?:id|unsubscribe)$/i.test(name));
}

function bodyParts(email: CheckedEmail): { text: string; links: { href: string; text: string }[] } {
  const html = getRenderableHtmlBody(email as Email);
  if (!html || typeof DOMParser === 'undefined') return { text: (getShownText(email as Email) ?? '').slice(0, MAX_TEXT), links: [] };
  const doc = parseHtmlSafely(html.slice(0, MAX_HTML));
  const links = [...doc.querySelectorAll('a[href]')].slice(0, MAX_LINKS)
    .map((a) => ({ href: a.getAttribute('href') ?? '', text: (a.textContent ?? '').trim() }));
  doc.querySelectorAll('style,script,title').forEach((node) => node.remove());
  doc.querySelectorAll('br,p,div,tr,li').forEach((node) => node.append('\n'));
  return { text: (doc.body?.textContent ?? '').slice(0, MAX_TEXT), links };
}

// --- What the text asks for: English, Thai, Chinese ---------------------------------

const PAYING = /\b(?:pay|paid|payment|payments|invoice|transfer|remit|remittance|deposit)\b|โอน|ชำระ|จ่าย|ใบแจ้งหนี้|付款|支付|轉賬|轉帳|转账|匯款|汇款|發票|发票/i;
const BANK_CHANGE = [
  /\b(?:our|my)\s+(?:new\s+)?(?:company\s+)?(?:bank|banking|account)(?:\s+account)?(?:\s+(?:details|information|info|number))?\s+(?:has|have|is|are)\s+(?:now\s+|just\s+|recently\s+)?(?:been\s+)?(?:changed|updated|new|moved|different)\b/i,
  /\b(?:changed|updated|switched|moved)\s+(?:our|my)\s+(?:company\s+)?bank(?:ing|s)?\b/i,
  /\b(?:our|my|this|the following)\s+new\s+(?:bank\s+)?(?:account|bank)\b/i,
  /\bnew\s+(?:bank(?:ing)?|payment)\s+(?:details|instructions)\b/i,
  /(?:เปลี่ยน|เปลี่ยนแปลง|แก้ไข)[^\n]{0,15}(?:บัญชีธนาคาร|เลขที่บัญชี|เลขบัญชี)|บัญชี(?:ธนาคาร)?ใหม่/,
  /(?:更改|更換|更换|變更|变更|新)[^\n。]{0,8}(?:銀行|银行|收款)[^\n。]{0,2}(?:帳戶|账户|戶口|户口|賬戶|帐户|帳號|账号|賬號)/,
];
const SECRET = String.raw`(?:passwords?|passcode|pin(?: code)?|otp|(?:verification|login|log-in|security|one[- ]time|confirmation|6[- ]digit|six[- ]digit) codes?|(?:seed|recovery) phrase)`;
const ASKS_CODE = [
  new RegExp(String.raw`\b(?:send|give|tell|forward|text)\s+(?:it\s+)?(?:me|us|back)\b[^.!?\n]{0,30}\b${SECRET}\b`, 'gi'),
  new RegExp(String.raw`\b(?:reply|respond|write back)\b[^.!?\n]{0,20}\bwith\b[^.!?\n]{0,25}\b${SECRET}\b`, 'gi'),
  new RegExp(String.raw`\b(?:share|send|provide|forward)\s+(?:your|the)\s+[^.!?\n]{0,20}\b${SECRET}\s+(?:to|with)\s+(?:me|us|our)\b`, 'gi'),
  /(?:ส่ง|แจ้ง|บอก)[^\n]{0,15}(?:รหัสผ่าน|รหัสยืนยัน|รหัส\s*OTP|OTP)[^\n]{0,30}(?:ให้เรา|ให้ฉัน|ให้ผม|กลับมา|มาให้|มาที่)/gi,
  /(?:驗證碼|验证码|密碼|密码)[^\n。]{0,12}(?:發|发|傳|传|告訴|告诉|回覆|回复|提供)[^\n。]{0,4}(?:我|客服)/g,
];
// "Never send us your password" is what honest senders write.
const NOT = /\b(?:never|not|don['’]?t|won['’]?t|nobody|no one|avoid|without)\b|อย่า|ไม่|ห้าม|不要|不會|不会|勿|切勿/i;
const GIFT_CARD = /\b(?:buy|purchase|get|pick up)\b[^.!?\n]{0,40}\b(?:gift|itunes|steam|google play)\s*cards?\b/i;
const CARD_CODE = /\b(?:codes?|scratch|photos?|pictures?)\b/i;
const THREAT = /\byour\s+(?:\w+\s+){0,2}(?:account|mailbox|access|password|email)\s+(?:will|is going to|is about to|has been|is)\s+(?:be\s+)?(?:closed|suspended|locked|deleted|terminated|deactivated|disabled|blocked|expired?)\b|บัญชี[^\n]{0,15}(?:จะถูก|ถูก)(?:ระงับ|ปิด|ล็อก)|(?:帳戶|账户|賬戶|戶口|帐户)[^\n。]{0,10}(?:停用|凍結|冻结|關閉|关闭|鎖定|锁定)/i;
const DONT_CALL = /\b(?:do not|don['’]?t|please avoid|no need to|can['’]?t (?:take|answer)|cannot (?:take|answer))\s+(?:call|calling|calls|phone|a call|the phone)\b|\bkeep this (?:confidential|between us|secret)\b|อย่าโทร|ไม่ต้องโทร|不要(?:打電話|打电话|致電|致电)|請勿致電|请勿致电/i;

function asksForCode(text: string): boolean {
  return ASKS_CODE.some((pattern) => [...text.matchAll(pattern)].some((match) => {
    const start = match.index ?? 0;
    const sentence = text.slice(Math.max(0, start - 45), start).split(/[.!?\n。]/).pop() ?? '';
    return !NOT.test(sentence + match[0]);
  }));
}

/** An IPv4 address that is not on a home or office network. */
function isPublicNumber(host: string): boolean {
  return /^\d{1,3}(?:\.\d{1,3}){3}$/.test(host)
    && !/^(?:10|127|0)\.|^192\.168\.|^169\.254\.|^172\.(?:1[6-9]|2\d|3[01])\./.test(host);
}

function linkSigns(links: { href: string; text: string }[], known: ReadonlySet<string>, fromRoot: string, listMail: boolean, failed: boolean): ScamSign[] {
  const signs: ScamSign[] = [];
  for (const { href, text } of links) {
    if (!/^https?:/i.test(href.trim())) continue;
    let url: URL;
    try { url = new URL(href.trim()); } catch { continue; }
    const host = url.hostname.toLowerCase();
    if (isPublicNumber(host)) { signs.push({ id: 'link_number', weight: 2, values: { address: host } }); continue; }
    const root = rootOf(host);
    if (!root) continue;
    // https://paypal.com@elsewhere.example opens elsewhere.example.
    if (/\.[a-z]{2,}$/i.test(decodeURIComponentSafe(url.username))) {
      signs.push({ id: 'link_hidden', weight: 2, values: { shown: decodeURIComponentSafe(url.username), address: root } });
      continue;
    }
    const like = lookalikeOf(root, known, false);
    if (like) { signs.push({ id: 'link_lookalike', weight: 2, values: { address: root, real: like } }); continue; }

    const shown = /^(?:https?:\/\/)?((?:[\p{L}\p{N}-]+\.)+\p{L}{2,})(?:[/?#:]\S*)?$/iu.exec(text);
    if (!shown) continue;
    const shownRoot = rootOf(shown[1]);
    const brand = BRANDS.find((b) => b.domains.includes(shownRoot));
    if (!shownRoot || shownRoot === root || brand?.domains.includes(root) || LINK_TRACKERS.has(root)) continue;
    // A bank's or a shop's address on a link that opens someone else's site. Their own mail counts clicks elsewhere.
    if (brand) {
      if (!listMail && (failed || !brand.domains.includes(fromRoot))) signs.push({ id: 'link_other', weight: 2, values: { shown: shownRoot, address: root } });
    } else if (!listMail && root !== fromRoot && /^(?:https?:\/\/|www\.)/i.test(text)) {
      signs.push({ id: 'link_other', weight: 1, values: { shown: shownRoot, address: root } });
    }
  }
  return signs;
}

function decodeURIComponentSafe(value: string): string {
  try { return decodeURIComponent(value); } catch { return value; }
}

/** Every warning sign of the message, the heaviest first, one of each kind. */
export function findScamSigns(email: CheckedEmail, { ownDomains, knownAddresses }: ScamContext): ScamSign[] {
  const from = email.from?.[0];
  const fromAddress = (from?.email ?? '').trim().toLowerCase();
  const fromRoot = rootOf(domainOf(fromAddress));
  if (!fromRoot) return [];
  const failed = senderCheckFailed(email);
  const own = new Set(ownDomains.map(rootOf).filter(Boolean));
  const inContacts = knownAddresses.has(fromAddress) && !failed;
  const known = new Set([...own, ...BRANDS.flatMap((b) => b.domains), ...FREE_MAIL]);
  for (const address of knownAddresses) {
    const root = rootOf(domainOf(address));
    if (root) known.add(root);
  }
  const listMail = isListMail(email);
  const signs: ScamSign[] = [];

  if (failed) signs.push({ id: 'sender_check', weight: 1, values: {} });

  // --- Who it says it is from ---
  const like = inContacts ? null : lookalikeOf(fromRoot, known, true);
  if (like) signs.push({ id: 'lookalike', weight: 2, values: { address: fromRoot, real: like } });

  const name = (from?.name ?? '').trim().slice(0, 200);
  const forOthers = /\b(?:via|on behalf of)\b/i.test(name) || (SENDS_FOR_OTHERS.has(fromRoot) && !failed);
  if (name && !forOthers && !inContacts) {
    const inName = /[^\s<>"'()@]+@((?:[\p{L}\p{N}-]+\.)+\p{L}{2,})/iu.exec(name);
    const nameRoot = inName ? rootOf(inName[1]) : '';
    if (nameRoot && nameRoot !== fromRoot) {
      signs.push({ id: 'name_address', weight: known.has(nameRoot) ? 2 : 1, values: { shown: inName![0], address: fromAddress } });
    } else if (!own.has(fromRoot)) {
      const brand = BRANDS.find((b) => b.name.test(name));
      const label = fromRoot.split('.')[0];
      if (brand && !brand.domains.includes(fromRoot) && !brand.domains.some((domain) => domain.split('.')[0] === label)) {
        // hsbc-alerts.com is a copy; hsbc.co.uk is the bank; amazonaws.com may well be the company, so it only counts beside another sign.
        const maybeTheirs = !label.includes('-') && brand.words.some((word) => fromRoot.includes(word));
        signs.push({ id: 'name_brand', weight: maybeTheirs ? 1 : 2, values: { shown: name.replace(/\p{C}/gu, "").slice(0, 60), address: fromAddress } });
      }
    }
  }

  // --- Where a reply goes ---
  const replyAddress = (email.replyTo?.[0]?.email ?? '').trim().toLowerCase();
  const replyRoot = rootOf(domainOf(replyAddress));
  if (replyRoot && replyRoot !== fromRoot && !knownAddresses.has(replyAddress) && !own.has(replyRoot)) {
    const replyLike = lookalikeOf(replyRoot, new Set([...known, fromRoot]), true);
    if (replyLike) signs.push({ id: 'lookalike_reply', weight: 2, values: { address: replyRoot, real: replyLike } });
    else if (FREE_MAIL.has(replyRoot) && !FREE_MAIL.has(fromRoot) && !listMail) {
      signs.push({ id: 'reply_elsewhere', weight: 1, values: { address: replyAddress } });
    }
  }

  // --- Files ---
  for (const file of email.attachments ?? []) {
    const fileName = (file.name ?? '').trim();
    if (PROGRAM.test(fileName)) signs.push({ id: 'file_program', weight: 2, values: { file: fileName.slice(-60) } });
    else if (WEB_PAGE.test(fileName) && !inContacts) signs.push({ id: 'file_page', weight: 1, values: { file: fileName.slice(-60) } });
  }

  // --- Links and words ---
  const { text: body, links } = bodyParts(email);
  signs.push(...linkSigns(links, known, fromRoot, listMail, failed));
  // Newsletters write about scams; colleagues write about their own bank.
  if (!listMail && !(own.has(fromRoot) && !failed)) {
    const text = `${email.subject ?? ''}\n${body}`;
    if (PAYING.test(text) && BANK_CHANGE.some((pattern) => pattern.test(text))) signs.push({ id: 'bank_change', weight: 2, values: {} });
    if (asksForCode(text)) signs.push({ id: 'asks_code', weight: 2, values: {} });
    if (GIFT_CARD.test(text) && CARD_CODE.test(text)) signs.push({ id: 'gift_card', weight: 2, values: {} });
    if (THREAT.test(text) && !inContacts) signs.push({ id: 'account_threat', weight: 1, values: {} });
    if (DONT_CALL.test(text) && !inContacts) signs.push({ id: 'dont_call', weight: 1, values: {} });
  }

  const once = new Map<ScamSignId, ScamSign>();
  for (const sign of signs) {
    const before = once.get(sign.id);
    if (!before || before.weight < sign.weight) once.set(sign.id, sign);
  }
  return [...once.values()].sort((a, b) => b.weight - a.weight);
}

/** The signs to show above the message; empty when there is too little to warn about. */
export function scamWarning(email: CheckedEmail, context: ScamContext): ScamSign[] {
  const signs = findScamSigns(email, context);
  return signs.reduce((sum, sign) => sum + sign.weight, 0) >= SHOW_FROM ? signs : [];
}
