import type { MockEmail } from './mail-data';
import { hoursAgo } from './fixture-dates';

/** Kumi Mail: made-up messages to try the scam warning on; only with KUMI_SCAM_SAMPLES=1 in the practice mailbox. */
interface Sample { name: string; email: string; subject: string; body: string; html?: boolean; replyTo?: string; file?: string }

const SAMPLES: Sample[] = [
  { name: 'Harbour Print Supplies', email: 'accounts@harbour-print.example', replyTo: 'harbour.accounts@gmail.com', subject: 'New bank details for invoice 2291',
    body: 'Dear customer,\n\nOur bank has changed. Please pay invoice 2291 (HK$48,600) to our new account today before 5:00 pm, or your order will be cancelled.\n\nI am in meetings all day, so please don\'t call. Just reply here when it is done.\n\nAccounts team' },
  { name: 'HSBC Hong Kong', email: 'no-reply@secure-mailer.example', subject: 'Please confirm your account', html: true,
    body: '<p>Your account will be locked today.</p><p><a href="https://login.evil.example/x">https://www.hsbc.com.hk/login</a></p>' },
  { name: 'Delivery team', email: 'parcel@quickpost.example', subject: 'Your parcel is waiting', body: 'Please open the attached form.', file: 'delivery-form.pdf.exe' },
  { name: 'ฝ่ายบัญชี', email: 'account@supplier-th.example', subject: 'แจ้งเปลี่ยนบัญชี', body: 'บริษัทเปลี่ยนเลขที่บัญชี กรุณาโอนเงินเข้าบัญชีใหม่ภายในวันนี้' },
  { name: 'May Chan', email: 'may@orchid-cafe.example', subject: 'Order for Friday (a normal email)', body: 'Can we add 20 more boxes for Friday? Please send the invoice as usual.' },
  { name: 'Orchid App', email: 'no-reply@orchid-app.example', subject: 'Your login code (a normal email)', body: 'Your verification code is 482913. Never share this code with anyone.' },
];

export function kumiScamSamples(): (MockEmail & { replyTo?: { name: string; email: string }[] })[] {
  if (process.env.KUMI_SCAM_SAMPLES !== '1') return [];
  return SAMPLES.map((s, i) => {
    const part = { partId: 'p1', blobId: `kumi-scam-${i}`, size: s.body.length, type: s.html ? 'text/html' : 'text/plain' };
    return {
      id: `kumi-scam-${i}`, threadId: `kumi-scam-thread-${i}`, mailboxIds: { 'mb-inbox': true }, keywords: {}, size: s.body.length, receivedAt: hoursAgo(0),
      from: [{ name: s.name, email: s.email }], to: [{ name: 'Dev User', email: 'dev@localhost' }], cc: [],
      ...(s.replyTo ? { replyTo: [{ name: '', email: s.replyTo }] } : {}),
      subject: s.subject, preview: s.body.replace(/<[^>]+>/g, ' ').trim().slice(0, 120), hasAttachment: !!s.file,
      textBody: s.html ? [] : [part], htmlBody: s.html ? [part] : [], bodyValues: { p1: { value: s.body } },
      ...(s.file ? { attachments: [{ partId: 'f1', blobId: `kumi-scam-file-${i}`, size: 1200, name: s.file, type: 'application/octet-stream' }] } : {}),
    };
  });
}
