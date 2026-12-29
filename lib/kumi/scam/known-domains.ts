/** Kumi Mail: names scammers often borrow, with the sites that are really theirs. Lowercase registrable domains. */
export interface Brand {
  /** The sender's name starts with it. */
  name: RegExp;
  /** A domain with one of these words in it may be theirs: it counts only beside another sign, unless the name has a hyphen. */
  words: readonly string[];
  domains: readonly string[];
}

export const BRANDS: readonly Brand[] = [
  { name: /^paypal\b/i, words: ['paypal'], domains: ['paypal.com'] },
  { name: /^(?:hsbc\b|滙豐|汇丰)/i, words: ['hsbc'], domains: ['hsbc.com.hk', 'hsbc.com', 'hsbc.co.th'] },
  { name: /^(?:hang seng\b|恒生)/i, words: ['hangseng'], domains: ['hangseng.com'] },
  { name: /^standard chartered\b/i, words: ['standardchartered'], domains: ['sc.com', 'standardchartered.com'] },
  { name: /^bank of china\b/i, words: ['bochk', 'bankofchina', 'boc.'], domains: ['bochk.com', 'bankofchina.com', 'boc.cn'] },
  { name: /^(?:kasikorn\s?bank\b|kbank\b|กสิกร|ธนาคารกสิกร)/i, words: ['kasikorn', 'kbank'], domains: ['kasikornbank.com'] },
  { name: /^(?:siam commercial bank\b|scb\b|ไทยพาณิชย์|ธนาคารไทยพาณิชย์)/i, words: ['scb'], domains: ['scb.co.th'] },
  { name: /^(?:bangkok bank\b|ธนาคารกรุงเทพ)/i, words: ['bangkokbank', 'bbl'], domains: ['bangkokbank.com'] },
  { name: /^(?:krungthai\b|krung thai bank\b|ธนาคารกรุงไทย)/i, words: ['krungthai', 'ktb'], domains: ['krungthai.com', 'ktb.co.th'] },
  { name: /^dhl\b/i, words: ['dhl'], domains: ['dhl.com'] },
  { name: /^fedex\b/i, words: ['fedex'], domains: ['fedex.com'] },
  { name: /^(?:thailand post\b|ไปรษณีย์ไทย)/i, words: ['thailandpost'], domains: ['thailandpost.co.th', 'thailandpost.com'] },
  { name: /^(?:hong\s?kong post\b|香港郵政)/i, words: ['hongkongpost', 'post.gov'], domains: ['hongkongpost.hk', 'post.gov.hk'] },
  { name: /^netflix\b/i, words: ['netflix'], domains: ['netflix.com'] },
  { name: /^microsoft\b/i, words: ['microsoft', 'office', 'azure'], domains: ['microsoft.com', 'office.com', 'live.com', 'microsoftonline.com'] },
  { name: /^amazon\b/i, words: ['amazon', 'aws'], domains: ['amazon.com', 'amazon.co.jp', 'amazon.co.uk'] },
  { name: /^(?:facebook|whatsapp|instagram)\b/i, words: ['facebook', 'whatsapp', 'instagram', 'meta'], domains: ['facebook.com', 'facebookmail.com', 'whatsapp.com', 'instagram.com', 'meta.com'] },
  { name: /^shopee\b/i, words: ['shopee'], domains: ['shopee.co.th', 'shopee.com'] },
  { name: /^lazada\b/i, words: ['lazada'], domains: ['lazada.co.th', 'lazada.com'] },
];

/** Anybody can open a mailbox there. */
export const FREE_MAIL: ReadonlySet<string> = new Set([
  'gmail.com', 'googlemail.com', 'outlook.com', 'hotmail.com', 'live.com', 'msn.com', 'yahoo.com', 'yahoo.com.hk', 'yahoo.co.th', 'ymail.com',
  'icloud.com', 'me.com', 'aol.com', 'proton.me', 'protonmail.com', 'gmx.com', 'mail.com', 'mail.ru', 'yandex.com', 'qq.com', '163.com', '126.com', 'zoho.com',
]);

/** Services that count clicks or check links on the way: another address there says nothing. */
export const LINK_TRACKERS: ReadonlySet<string> = new Set([
  'sendgrid.net', 'list-manage.com', 'mailchimp.com', 'mandrillapp.com', 'awstrack.me', 'amazonses.com', 'klaviyomail.com', 'klclick.com',
  'hubspotlinks.com', 'hubspotemail.net', 'hs-sales-engage.com', 'mailgun.org', 'mailgun.net', 'sparkpostmail.com', 'mjt.lu', 'sendinblue.com',
  'brevo.com', 'rs6.net', 'constantcontact.com', 'exacttarget.com', 'salesforce.com', 'outlook.com', 'urldefense.com', 'proofpoint.com',
  'mimecast.com', 'google.com', 'lnkd.in', 'linkedin.com', 'zendesk.com', 'intercom-mail.com', 'customeriomail.com', 'postmarkapp.com', 'pstmrk.it',
]);

/** Services that write in a customer's name from their own address. */
export const SENDS_FOR_OTHERS: ReadonlySet<string> = new Set([
  'google.com', 'docusign.net', 'dropbox.com', 'zoom.us', 'zendesk.com', 'microsoft.com', 'intuit.com', 'xero.com', 'stripe.com', 'calendly.com',
  'github.com', 'notion.so', 'slack.com', 'adobesign.com', 'wetransfer.com', 'freshdesk.com', 'shopify.com', 'shopifyemail.com',
]);
