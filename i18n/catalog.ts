import { mergeMessages } from './merge-messages';
import { addPlainLanguage } from './plain-language';
import { firstScreenPaths, pickMessages } from './first-screen';

type Messages = Record<string, unknown>;

/**
 * The catalog a server layout hands to IntlProvider: the locale's strings with
 * their plain wording, and English under them for anything not translated.
 * Merged here, so the browser doesn't need its own copy of English to draw the
 * page (it was half a megabyte of script on every first load). Throws for a
 * locale without a catalog.
 */
export async function loadCatalog(locale: string): Promise<Messages> {
  const own = await addPlainLanguage(locale, (await import(`@/locales/${locale}/common.json`)).default as Messages);
  if (locale === 'en') return withKumi(locale, own);
  const english = await addPlainLanguage('en', (await import('@/locales/en/common.json')).default as Messages);
  return withKumi(locale, mergeMessages(english, own));
}

/**
 * The first screen's part of the catalog (i18n/first-screen.ts) for the page at
 * `pathname`, for the pages whose surface draws only that before IntlProvider
 * fetches the rest. A message deep link gets the reader's part as well.
 */
export async function loadFirstScreenCatalog(locale: string, pathname = '/'): Promise<Messages> {
  return pickMessages(await loadCatalog(locale), firstScreenPaths(pathname));
}

/**
 * Kumi Mail: its own wording on top of the catalog ("Drive" for Files), from
 * kumi/messages/<locale>.json; English's under every other locale. See KUMI_CHANGES.md.
 */
async function withKumi(locale: string, messages: Messages): Promise<Messages> {
  const english = (await import('@/kumi/messages/en.json')).default as Messages;
  const own = await import(`@/kumi/messages/${locale}.json`).then((m) => m.default as Messages).catch(() => null);
  return mergeMessages(mergeMessages(messages, locale === 'en' || !own ? english : {}), own ?? {});
}
