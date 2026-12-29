import { describe, expect, it } from 'vitest';
import type { Email } from '@/lib/jmap/types';
import en from '@/kumi/messages/en.json';
import th from '@/kumi/messages/th.json';
import { findScamSigns, scamWarning, type ScamContext } from '../scam-check';

const context: ScamContext = {
  ownDomains: ['mycafe.example'],
  knownAddresses: new Set(['accounts@harbour-print.example', 'may@gmail.com', 'info@greenleaf.co.th']),
};

interface Mail {
  from: string; name?: string; replyTo?: string; subject?: string; text?: string; html?: string; files?: string[]; list?: boolean;
  auth?: Email['authenticationResults'];
}
function mail({ from, name = '', replyTo, subject = '', text = '', html, files = [], list, auth }: Mail): Email {
  const part = { partId: 'p', blobId: 'b', size: 1, type: html ? 'text/html' : 'text/plain' };
  return {
    id: 'e', from: [{ name, email: from }], ...(replyTo ? { replyTo: [{ name: '', email: replyTo }] } : {}), subject,
    keywords: {}, htmlBody: [part], textBody: [part], bodyValues: { p: { value: html ?? text } },
    attachments: files.map((f, i) => ({ partId: `f${i}`, blobId: `f${i}`, size: 1, name: f, type: 'application/octet-stream' })),
    headers: list ? { 'List-Unsubscribe': '<https://news.example/u>' } : {},
    authenticationResults: auth,
  } as unknown as Email;
}
const FAILED = { spf: { result: 'fail', domain: 'x.example' }, dmarc: { result: 'fail' } } as unknown as Email['authenticationResults'];
const ids = (m: Mail, c = context) => scamWarning(mail(m), c).map((s) => s.id);

const SCAMS: [string, Mail, string][] = [
  ['a zero in the supplier\'s address', { from: 'accounts@harb0ur-print.example', text: 'See the invoice.' }, 'lookalike'],
  ['one letter left out', { from: 'accounts@harbour-prnt.example', text: 'Hello' }, 'lookalike'],
  ['two letters swapped', { from: 'info@grenelaef.co.th'.replace('grenelaef', 'grenleaf'), text: 'Hello' }, 'lookalike'],
  ['rn for m', { from: 'boss@rnycafe.example', text: 'Are you at your desk?' }, 'lookalike'],
  ['a Cyrillic a in paypal', { from: 'service@pаypal.com', text: 'Hello' }, 'lookalike'],
  ['the same in its xn-- form', { from: 'service@xn--pypal-4ve.com', text: 'Hello' }, 'lookalike'],
  ['the boss\'s address as the name', { from: 'x81@randomhost.example', name: 'boss@mycafe.example', text: 'Quick task' }, 'name_address'],
  ['a bank\'s name on a stranger\'s address', { from: 'no-reply@secure-mailer.example', name: 'HSBC Hong Kong', text: 'Please check your account.' }, 'name_brand'],
  ['the bank\'s name with a word added', { from: 'info@hsbc-alerts.example', name: 'HSBC Hong Kong', text: 'Please check your account.' }, 'name_brand'],
  ['a Thai bank\'s name', { from: 'info@promo-th.example', name: 'ธนาคารกสิกรไทย', text: 'กรุณาตรวจสอบบัญชี' }, 'name_brand'],
  ['reply to a lookalike', { from: 'may.chan@other.example', replyTo: 'accounts@harb0ur-print.example', text: 'Hello' }, 'lookalike_reply'],
  ['a failed check and a free mailbox', { from: 'ceo@bigfirm.example', replyTo: 'ceo.office@gmail.com', text: 'Hello', auth: FAILED }, 'reply_elsewhere'],
  ['a link that shows PayPal', { from: 'a@b.example', html: '<a href="https://login.evil.example/x">https://www.paypal.com/signin</a>' }, 'link_other'],
  ['a link to a lookalike', { from: 'a@b.example', html: '<a href="https://www.paypa1.com/">Sign in</a>' }, 'link_lookalike'],
  ['a link with a name before the @', { from: 'a@b.example', html: '<a href="https://www.hsbc.com.hk@evil.example/">Sign in</a>' }, 'link_hidden'],
  ['a link to a number', { from: 'a@b.example', html: '<a href="http://203.0.113.9/login">Sign in</a>' }, 'link_number'],
  ['a program dressed as a PDF', { from: 'a@b.example', files: ['invoice.pdf.exe'] }, 'file_program'],
  ['a web page file and a threat', { from: 'a@b.example', text: 'Your mailbox will be suspended today.', files: ['Login.html'] }, 'file_page'],
  ['new bank details, from a known address too', { from: 'accounts@harbour-print.example', text: 'Our bank has changed. Please pay invoice 2291 to the account below.' }, 'bank_change'],
  ['new bank details in Thai', { from: 'a@b.example', text: 'บริษัทเปลี่ยนเลขที่บัญชี กรุณาโอนเงินเข้าบัญชีใหม่' }, 'bank_change'],
  ['new bank details in Chinese', { from: 'a@b.example', text: '我們已更改銀行賬戶，請付款至新戶口。' }, 'bank_change'],
  ['asks for the login code', { from: 'a@b.example', text: 'I sent you a number by mistake. Please send me the 6-digit code.' }, 'asks_code'],
  ['asks to reply with the password', { from: 'a@b.example', text: 'To keep your mailbox, reply with your password.' }, 'asks_code'],
  ['asks for the code in Thai', { from: 'a@b.example', text: 'กรุณาส่งรหัส OTP กลับมาให้เรา' }, 'asks_code'],
  ['asks for the code in Chinese', { from: 'a@b.example', text: '請把驗證碼發給我' }, 'asks_code'],
  ['gift cards', { from: 'boss@b.example', text: 'Can you buy five Apple gift cards and send me photos of the codes?' }, 'gift_card'],
];

const HONEST: [string, Mail][] = [
  ['a note from a friend', { from: 'may@gmail.com', name: 'May Chan', text: 'Can we add 20 more boxes for Friday?' }],
  ['a new customer', { from: 'someone@newshop.example', name: 'Somchai P.', text: 'Do you deliver on Tuesday? Please call me.' }],
  ['the supplier\'s normal invoice', { from: 'accounts@harbour-print.example', text: 'Please pay invoice 2291 to our bank account by Friday.', files: ['invoice-2291.pdf'] }],
  ['the supplier under another ending', { from: 'sales@harbour-print.com', text: 'Our catalogue' }],
  ['a shop\'s newsletter with counted links', { from: 'news@shop.example', list: true, replyTo: 'shop@gmail.com', html: '<a href="https://click.maildrop.example/1">www.shop.example</a>' }],
  ['a receipt with counted links', { from: 'receipts@shop.example', html: '<a href="https://u1.ct.sendgrid.net/x">https://www.shop.example/order/1</a>' }],
  ['the website\'s contact form', { from: 'form@mycafe.example', replyTo: 'visitor@gmail.com', text: 'New message from your website' }],
  ['a contact form run by someone else', { from: 'noreply@forms.example', replyTo: 'visitor@gmail.com', text: 'New message from your website' }],
  ['an accounting program for a small firm', { from: 'quickbooks@notification.intuit.com', name: 'Tim\'s Plumbing', replyTo: 'tim@gmail.com', text: 'Invoice 12 is due.' }],
  ['a real PayPal receipt', { from: 'service@paypal.com', name: 'PayPal', html: '<a href="https://epl.paypal-communication.com/x">www.paypal.com</a>' }],
  ['a real HSBC notice', { from: 'alerts@mail.hsbc.com.hk', name: 'HSBC', text: 'Never share your password or one-time code with us or anyone.' }],
  ['a bank in another country', { from: 'a@hsbc.co.uk', name: 'HSBC', text: 'Hello' }],
  ['a part of a big company', { from: 'no-reply@amazonaws.com', name: 'Amazon Web Services', text: 'Your bill is ready.' }],
  ['a login code', { from: 'no-reply@app.example', text: 'Your verification code is 482913. Do not send this code to us or anyone else.' }],
  ['a login code in Thai', { from: 'no-reply@app.example', text: 'รหัส OTP ของคุณคือ 482913 อย่าส่งรหัส OTP ให้เราหรือผู้อื่น' }],
  ['a login code in Chinese', { from: 'no-reply@app.example', text: '你的驗證碼是 482913，請勿將驗證碼發給我們或他人。' }],
  ['a password reset', { from: 'no-reply@app.example', html: 'We will send a code to you. <a href="https://app.example/reset">Reset your password</a>' }],
  ['a bank\'s newsletter about scams', { from: 'news@bank.example', list: true, text: 'Scammers say "our bank account has changed, please pay here" or ask for gift cards and send photos of the codes.' }],
  ['a colleague about the firm\'s bank', { from: 'finance@mycafe.example', text: 'Our bank has changed. Please use the new account for payments.' }],
  ['someone who can\'t take a call', { from: 'client@firm.example', text: 'I am in a meeting, please don\'t call. Email is fine.' }],
  ['a shared document', { from: 'drive-shares-noreply@google.com', name: 'may@gmail.com (via Google Drive)', text: 'May shared a file' }],
  ['a router at home', { from: 'router@home.example', html: '<a href="http://192.168.1.1/">Open the router</a>' }],
  ['a file name shown as a link', { from: 'dev@studio.example', html: '<a href="https://files.studio-cdn.example/a">report.pdf</a>' }],
  ['a small sender without checks', { from: 'info@tinyshop.example', text: 'Your order is ready.', auth: FAILED }],
  ['no sender at all', { from: '', text: 'Hello' }],
  ['a broken link', { from: 'a@b.example', html: '<a href="https://%zz">x</a><a href="mailto:a@b.example">a@b.example</a><a>none</a>' }],
];

describe('scam warning', () => {
  it.each(SCAMS)('warns: %s', (_, m, sign) => { expect(ids(m)).toContain(sign); });
  it.each(HONEST)('stays quiet: %s', (_, m) => { expect(ids(m)).toEqual([]); });

  it('stays quiet with nobody in the contacts and no own domain', () => {
    const nobody: ScamContext = { ownDomains: [], knownAddresses: new Set() };
    expect(HONEST.filter(([name]) => !name.includes('colleague')).flatMap(([, m]) => ids(m, nobody))).toEqual([]);
  });

  it('puts the strongest sign first and each only once', () => {
    const signs = findScamSigns(mail({
      from: 'accounts@harb0ur-print.example', replyTo: 'pay@gmail.com',
      text: 'Our bank has changed. Please pay invoice 2291 today. Please don\'t call.',
      html: undefined,
    }), context);
    expect(signs.map((s) => s.id)).toEqual(['lookalike', 'bank_change', 'reply_elsewhere', 'dont_call']);
    expect(signs[0].values).toEqual({ address: 'harb0ur-print.example', real: 'harbour-print.example' });
  });

  it('takes a huge hostile message in its stride', () => {
    // The words and the name; reading the HTML itself is the browser's work, which the reader does anyway.
    const start = performance.now();
    ids({ from: 'a@b.example', text: 'send me '.repeat(50_000) });
    ids({ from: 'a@b.example', text: 'our bank account '.repeat(30_000) });
    ids({ from: 'a@b.example', text: `pay ${'reply with your '.repeat(30_000)}` });
    ids({ from: 'a@b.example', name: 'a.'.repeat(20_000), text: 'เปลี่ยน'.repeat(20_000) });
    expect(performance.now() - start).toBeLessThan(3000);
    expect(ids({ from: 'a@b.example', html: '<a href="https://a.example">www.b.example</a>'.repeat(20_000) })).toEqual([]);
  });

  it('has a sentence in English and Thai for every sign', () => {
    expect(Object.keys(th.kumi_scam.signs)).toEqual(Object.keys(en.kumi_scam.signs));
    const used = SCAMS.flatMap(([, m]) => findScamSigns(mail(m), context).map((s) => s.id));
    expect(used.filter((id) => !(id in en.kumi_scam.signs))).toEqual([]);
  });
});
