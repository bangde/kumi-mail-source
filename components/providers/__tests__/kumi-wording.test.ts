import { describe, expect, it } from 'vitest';
import { loadCatalog } from '@/i18n/catalog';
import { LOCALE_LOADERS } from '../intl-provider';
import english from '@/kumi/messages/en.json';
import janet from '@/kumi/plugins/kumi-assistant/manifest.json';

// The browser fetches the rest of its catalog itself: without Kumi's own wording there, a Kumi text drew its raw key.
describe("Kumi's own wording in the browser", () => {
  it.each(['en', 'th', 'de', 'zh', 'zh-TW', 'ja', 'ko', 'vi', 'hi'])('%s has the same words as the server', async (locale) => {
    const browser = await LOCALE_LOADERS[locale]();
    expect(browser).toEqual(await loadCatalog(locale));
    expect(browser.kumi_scam).toHaveProperty('title');
  });

  // The languages of our customers have every word of Kumi's own, with the same {blanks}; the admin pages are Thai and English only.
  const flat = (o: object, at = ''): [string, string][] => Object.entries(o).flatMap(([k, v]) => (typeof v === 'string' ? [[at + k, v] as [string, string]] : v === null || typeof v !== 'object' ? [] : flat(v, `${at}${k}.`)));
  const blanks = (s: string) => [...new Set([...s.matchAll(/\{(\w+)[,}]/g)].map((m) => m[1]))].sort();
  it.each(['th', 'zh', 'zh-TW', 'ja', 'ko', 'vi', 'hi'])('%s has all of them translated', async (locale) => {
    const own = new Map(flat((await import(`@/kumi/messages/${locale}.json`)).default));
    for (const [key, text] of flat(english)) if (!key.startsWith('admin.')) { expect(own.get(key), key).toBeTruthy(); expect(blanks(own.get(key)!), key).toEqual(blanks(text)); }
    const words = (janet.locales as Record<string, Record<string, string>>)[locale];
    expect(Object.keys(janet.locales.en).filter((k) => !words[k])).toEqual([]); expect(words['plugin.description']).toBeTruthy();
  });

  // A new release of the mail program may bring sentences that nobody translated: add them to kumi/messages/<locale>.json.
  const SAME = /^(language\.|settings\.advanced\.about\.|settings\.email_behavior\.sub_address|settings\.account\.auth_method|admin\.|plugins\.connect\.server_hint|ux_p3_search\.search\.|contacts\.(detail|form)\.freebusy_uri|email_viewer\.details\.in_reply_to|.*placeholder)/;
  // Hindi is ours: Bulwark has none. Left in English on purpose, English shows there: setup, mail proxy, desktop app and folder sync, admin notes.
  const HINDI_ENGLISH = /^(setup|mail_proxy|desktop(?!Reminders|Ui)\w*|files_sync\w*|policy_impact|admin_access|connector_link)\./;
  it.each(['th', 'zh', 'zh-TW', 'ja', 'ko', 'vi', 'hi'])('%s shows no English sentence', async (locale) => {
    const en = new Map(flat(await loadCatalog('en')));
    const left = flat(await loadCatalog(locale)).filter(([k, v]) => (en.get(k) === v || (locale !== 'vi' && !/[\u0900-\u097f\u0e00-\u9fff\uac00-\ud7a3]/.test(v))) && !SAME.test(k) && !(locale === 'hi' && HINDI_ENGLISH.test(k)) && (v.replace(/\{[^}]*\}/g, '').match(/[A-Za-z]{2,}/g) ?? []).length >= 3);
    expect(left).toEqual([]);
  });
});
