"use client";

// Kumi Mail: the frame's own few words. The languages of kumi/messages; the others get English.

import { useLocale } from "next-intl";
import { useConfig } from "@/hooks/use-config";
import { helpIn } from "@/lib/help-links";

const STRINGS = {
  en: { unread: "{count} unread", storage: "{used} of {total} used" },
  th: { unread: "ยังไม่อ่าน {count}", storage: "ใช้ไป {used} จาก {total}" },
  "zh": { unread: "{count} 封未读", storage: "已用 {used}，共 {total}" },
  "zh-TW": { unread: "{count} 封未讀", storage: "已用 {used}，共 {total}" },
  "ja": { unread: "未読 {count} 件", storage: "{total} 中 {used} を使用" },
  "ko": { unread: "읽지 않음 {count}개", storage: "{total} 중 {used} 사용" },
  "vi": { unread: "{count} chưa đọc", storage: "Đã dùng {used} trên {total}" },
  "hi": { unread: "{count} अपठित", storage: "{total} में से {used} इस्तेमाल हुआ" },
} as const;
type Key = keyof typeof STRINGS.en;

export function useKumiShellT() {
  const locale = useLocale();
  const all = STRINGS as Record<string, Record<Key, string>>;
  const table: Record<Key, string> = all[locale] ?? all[locale.split("-")[0]] ?? STRINGS.en;
  return (key: Key, values: Record<string, string | number>) =>
    table[key].replace(/\{(\w+)\}/g, (_, name: string) => String(values[name] ?? ""));
}

// The footer's words, in every language of the app: [help, privacy, terms, program policies, name of the links].
const POLICY_KEYS = ["help", "privacy", "terms", "policies", "links"] as const;
type PolicyKey = (typeof POLICY_KEYS)[number];
const POLICY: Record<string, readonly [string, string, string, string, string]> = {
  en: ["Help", "Privacy", "Terms", "Program Policies", "Help and policies"],
  ar: ["المساعدة", "الخصوصية", "الشروط", "سياسات البرنامج", "المساعدة والسياسات"],
  ca: ["Ajuda", "Privadesa", "Condicions", "Polítiques del programa", "Ajuda i polítiques"],
  cs: ["Nápověda", "Soukromí", "Podmínky", "Pravidla programu", "Nápověda a pravidla"],
  da: ["Hjælp", "Privatliv", "Vilkår", "Programpolitikker", "Hjælp og politikker"],
  de: ["Hilfe", "Datenschutz", "Nutzungsbedingungen", "Programmrichtlinien", "Hilfe und Richtlinien"],
  el: ["Βοήθεια", "Απόρρητο", "Όροι", "Πολιτικές προγράμματος", "Βοήθεια και πολιτικές"],
  es: ["Ayuda", "Privacidad", "Términos", "Políticas del programa", "Ayuda y políticas"],
  et: ["Abi", "Privaatsus", "Tingimused", "Programmi eeskirjad", "Abi ja eeskirjad"],
  fa: ["راهنما", "حریم خصوصی", "شرایط", "خط‌مشی‌های برنامه", "راهنما و خط‌مشی‌ها"],
  fr: ["Aide", "Confidentialité", "Conditions", "Règlement du programme", "Aide et règlement"],
  he: ["עזרה", "פרטיות", "תנאים", "מדיניות התוכנית", "עזרה ומדיניות"],
  hi: ["मदद", "गोपनीयता", "शर्तें", "कार्यक्रम नीतियाँ", "मदद और नीतियाँ"],
  hu: ["Súgó", "Adatvédelem", "Feltételek", "Programszabályzat", "Súgó és szabályzatok"],
  it: ["Guida", "Privacy", "Termini", "Norme del programma", "Guida e norme"],
  ja: ["ヘルプ", "プライバシー", "利用規約", "プログラム ポリシー", "ヘルプとポリシー"],
  ko: ["도움말", "개인정보처리방침", "약관", "프로그램 정책", "도움말 및 정책"],
  lv: ["Palīdzība", "Konfidencialitāte", "Noteikumi", "Programmas politikas", "Palīdzība un politikas"],
  mn: ["Тусламж", "Нууцлал", "Нөхцөл", "Хөтөлбөрийн бодлого", "Тусламж ба бодлого"],
  nb: ["Hjelp", "Personvern", "Vilkår", "Programretningslinjer", "Hjelp og retningslinjer"],
  nl: ["Help", "Privacy", "Voorwaarden", "Programmabeleid", "Help en beleid"],
  nn: ["Hjelp", "Personvern", "Vilkår", "Programretningslinjer", "Hjelp og retningslinjer"],
  pl: ["Pomoc", "Prywatność", "Warunki", "Zasady programu", "Pomoc i zasady"],
  pt: ["Ajuda", "Privacidade", "Termos", "Políticas do programa", "Ajuda e políticas"],
  ro: ["Ajutor", "Confidențialitate", "Termeni", "Politicile programului", "Ajutor și politici"],
  ru: ["Справка", "Конфиденциальность", "Условия", "Правила программы", "Справка и правила"],
  sk: ["Pomocník", "Súkromie", "Podmienky", "Pravidlá programu", "Pomocník a pravidlá"],
  sl: ["Pomoč", "Zasebnost", "Pogoji", "Pravilniki programa", "Pomoč in pravilniki"],
  sv: ["Hjälp", "Integritet", "Villkor", "Programpolicyer", "Hjälp och policyer"],
  th: ["ช่วยเหลือ", "ความเป็นส่วนตัว", "ข้อกำหนด", "นโยบายโปรแกรม", "ความช่วยเหลือและนโยบาย"],
  tr: ["Yardım", "Gizlilik", "Şartlar", "Program Politikaları", "Yardım ve politikalar"],
  uk: ["Довідка", "Конфіденційність", "Умови", "Правила програми", "Довідка та правила"],
  vi: ["Trợ giúp", "Quyền riêng tư", "Điều khoản", "Chính sách chương trình", "Trợ giúp và chính sách"],
  zh: ["帮助", "隐私权", "条款", "计划政策", "帮助与政策"],
  "zh-TW": ["說明", "隱私權", "條款", "計畫政策", "說明與政策"],
};

export function useKumiPolicyT() {
  const row = POLICY[useLocale()] ?? POLICY.en;
  return (key: PolicyKey) => row[POLICY_KEYS.indexOf(key)];
}

/** Help, Privacy, Terms and Program Policies, those with an address, in this order everywhere. */
export function useKumiLinks() {
  const p = useKumiPolicyT();
  const locale = useLocale();
  const { helpUrl, loginPrivacyPolicyUrl, loginImprintUrl, programPoliciesUrl } = useConfig();
  return ([
    ["help", helpUrl && helpIn(helpUrl, locale)],
    ["privacy", loginPrivacyPolicyUrl],
    ["terms", loginImprintUrl],
    ["policies", programPoliciesUrl],
  ] as const).filter(([, href]) => /^https?:\/\//i.test(href)).map(([id, href]) => ({ id, href, label: p(id) }));
}
