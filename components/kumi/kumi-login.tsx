"use client";

// Kumi Mail: the two-step sign-in (email, then password) in the approved
// mockup's layout. Kumi-owned file: the core login page only calls into it.
// See KUMI_CHANGES.md.

import { useEffect, useState, type ReactNode } from "react";
import { useLocale } from "next-intl";
import { ChevronDown } from "@/components/icons";
import { LoginLanguagePicker } from "@/components/auth/login-language-picker";
import { useKumiPolicyT } from "@/components/kumi/strings";
import { useConfig } from "@/hooks/use-config";
import { withBasePath } from "@/lib/browser-navigation";
import "./kumi-login.css";

export type KumiLoginStep = "email" | "password";

// Kumi's own strings. English and Thai now; other languages fall back to English.
const STRINGS = {
  en: {
    sign_in: "Sign in",
    welcome: "Welcome",
    subtitle: "Use your Kumi Crew email address to open your mailbox.",
    confirm: "To continue, first confirm it’s you.",
    next: "Next",
    need_help: "Need help?",
    private_window: "Not your computer? Use a private window to sign in.",
    change_account: "Use a different email address",
    help: "Help",
    privacy: "Privacy",
    terms: "Terms",
    family: "Kumi Mail is part of the Kumi family, by S.J Consulting Group Asia Company Limited.",
    tag: "Kumi Mail",
  },
  th: {
    sign_in: "ลงชื่อเข้าใช้",
    welcome: "ยินดีต้อนรับ",
    subtitle: "ใช้อีเมล Kumi Crew ของคุณเพื่อเปิดกล่องจดหมาย",
    confirm: "เพื่อดำเนินการต่อ โปรดยืนยันว่าเป็นคุณ",
    next: "ถัดไป",
    need_help: "ต้องการความช่วยเหลือ?",
    private_window: "ไม่ใช่คอมพิวเตอร์ของคุณ? ใช้หน้าต่างส่วนตัวเพื่อลงชื่อเข้าใช้",
    change_account: "ใช้อีเมลอื่น",
    help: "ช่วยเหลือ",
    privacy: "ความเป็นส่วนตัว",
    terms: "ข้อกำหนด",
    family: "Kumi Mail เป็นส่วนหนึ่งของผลิตภัณฑ์ในกลุ่ม Kumi โดย S.J Consulting Group Asia Company Limited",
    tag: "Kumi Mail",
  },
} as const;
type KumiKey = keyof typeof STRINGS.en;

export function useKumiT() {
  const locale = useLocale();
  const table = (STRINGS as Record<string, Record<KumiKey, string>>)[locale.split("-")[0]] ?? STRINGS.en;
  return (key: KumiKey) => table[key] ?? STRINGS.en[key];
}

/** Which step shows. An address handed over (login_hint) starts at the password. */
export function useKumiLoginStep(startAtPassword: boolean) {
  const [step, setStep] = useState<KumiLoginStep>(startAtPassword ? "password" : "email");
  return { step, setStep };
}

/** The Kumi network mark (four coral nodes linked to a centre dot). */
export function KumiMark({ size = 44 }: { size?: number }) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 48 48" fill="none" className="kumi-mark">
      <g stroke="currentColor" strokeWidth="2.5" strokeLinecap="round">
        <line x1="12" y1="10" x2="12" y2="38" />
        <line x1="12" y1="24" x2="34" y2="12" />
        <line x1="12" y1="24" x2="34" y2="36" />
      </g>
      <g fill="currentColor">
        <circle cx="12" cy="10" r="3.4" />
        <circle cx="12" cy="38" r="3.4" />
        <circle cx="34" cy="12" r="3.4" />
        <circle cx="34" cy="36" r="3.4" />
        <circle cx="12" cy="24" r="6.25" />
      </g>
      <circle cx="12" cy="24" r="9.4" stroke="currentColor" strokeWidth="1.75" strokeOpacity="0.35" />
    </svg>
  );
}

/** The left column: mark, heading, and either the subtitle or the address chip with a way back. */
export function KumiLoginHeader({ step, username, onBack, heading }: { step: KumiLoginStep; username: string; onBack: () => void; heading?: string }) {
  const k = useKumiT();
  const address = username.trim();
  return (
    <div className="kumi-login-intro">
      <KumiMark />
      {step === "email" || !address ? (
        <>
          <h1 className="kumi-login-title">{heading || k("sign_in")}</h1>
          <p className="kumi-login-sub">{k("subtitle")}</p>
          <span className="kumi-login-tag"><span aria-hidden="true" />{k("tag")}</span>
        </>
      ) : (
        <>
          <h1 className="kumi-login-title">{k("welcome")}<span className="kumi-dot">.</span></h1>
          <button type="button" className="kumi-login-chip" onClick={onBack} aria-label={`${address}. ${k("change_account")}`} data-testid="kumi-login-back">
            <span className="kumi-login-chip-avatar" aria-hidden="true">{address.charAt(0).toUpperCase()}</span>
            <span dir="ltr">{address}</span>
            <ChevronDown className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </>
      )}
    </div>
  );
}

/** Under the card: the language on the left, the links on the right, and the family line below them. */
export function KumiLoginFooter() {
  const k = useKumiT();
  const p = useKumiPolicyT();
  const { helpUrl, loginPrivacyPolicyUrl, loginImprintUrl, programPoliciesUrl, loginWebsiteUrl } = useConfig();
  const links: Array<[string, string | undefined]> = [
    [k("help"), helpUrl],
    [k("privacy"), loginPrivacyPolicyUrl],
    [k("terms"), loginImprintUrl],
    [p("policies"), programPoliciesUrl],
    [loginWebsiteUrl ? new URL(loginWebsiteUrl).host.replace(/^www\./, "") : "", loginWebsiteUrl],
  ];
  return (
    <div className="kumi-login-footer">
      <div className="kumi-login-lang"><LoginLanguagePicker /></div>
      <nav className="kumi-login-links">
        {links.filter(([, href]) => href).map(([label, href]) => (
          <a key={href} href={href} target="_blank" rel="noopener noreferrer">{label}</a>
        ))}
      </nav>
      <p className="kumi-login-family">{k("family")}</p>
    </div>
  );
}

/** The step-one extras under the address: the private-window note. */
export function KumiEmailStepNote() {
  const k = useKumiT();
  return <p className="kumi-login-note">{k("private_window")}</p>;
}

/** The buttons row at the card's foot: a quiet link and the coral pill. */
export function KumiLoginActions({ step, busy, children, forgotUrl }: { step: KumiLoginStep; busy: boolean; children: ReactNode; forgotUrl?: string }) {
  const k = useKumiT();
  const { helpUrl } = useConfig();
  const quiet = step === "email" ? helpUrl : forgotUrl;
  return (
    <div className="kumi-login-actions">
      {step === "email" && quiet && <a href={quiet} target="_blank" rel="noopener noreferrer" className="kumi-login-quiet">{k("need_help")}</a>}
      {step === "email" ? (
        <button type="submit" className="kumi-login-primary" disabled={busy} data-testid="kumi-login-next">{k("next")}</button>
      ) : children}
    </div>
  );
}

/** The password step's first line. */
export function KumiConfirmLine() {
  const k = useKumiT();
  return <p className="kumi-login-confirm">{k("confirm")}</p>;
}

/** Focus the password when step two opens. */
export function useFocusOnStep(step: KumiLoginStep, ref: React.RefObject<HTMLInputElement | null>) {
  useEffect(() => {
    if (step === "password") ref.current?.focus();
  }, [step, ref]);
}

export const kumiLogoUrl = (url: string) => withBasePath(url);
