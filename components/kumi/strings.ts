"use client";

// Kumi Mail: the frame's own few words. English and Thai; other languages get English.

import { useLocale } from "next-intl";

const STRINGS = {
  en: { unread: "{count} unread", storage: "{used} of {total} used" },
  th: { unread: "ยังไม่อ่าน {count}", storage: "ใช้ไป {used} จาก {total}" },
} as const;
type Key = keyof typeof STRINGS.en;

export function useKumiShellT() {
  const locale = useLocale();
  const table: Record<Key, string> = (STRINGS as Record<string, Record<Key, string>>)[locale.split("-")[0]] ?? STRINGS.en;
  return (key: Key, values: Record<string, string | number>) =>
    table[key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
}
