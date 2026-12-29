import { mergeMessages } from './merge-messages';

type Messages = Record<string, unknown>;

/**
 * Kumi Mail: its own wording on top of the catalog ("Drive" for Files), from
 * kumi/messages/<locale>.json; English's under every locale. The
 * server's catalog and the browser's loaders both use it. See KUMI_CHANGES.md.
 */
export async function withKumi(locale: string, messages: Messages): Promise<Messages> {
  const english = (await import('@/kumi/messages/en.json')).default as Messages;
  const own = await import(`@/kumi/messages/${locale}.json`).then((m) => m.default as Messages).catch(() => null);
  return mergeMessages(mergeMessages(messages, english), own ?? {});
}
