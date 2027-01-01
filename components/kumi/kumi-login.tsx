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
import { helpIn } from "@/lib/help-links";
import "./kumi-login.css";

export type KumiLoginStep = "email" | "password";

// Kumi's own strings. The languages of kumi/messages; the others fall back to English.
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
    new_here: "New to Kumi Mail?",
    create_account: "Create account",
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
    new_here: "เพิ่งเริ่มใช้ Kumi Mail?",
    create_account: "สร้างบัญชี",
    help: "ช่วยเหลือ",
    privacy: "ความเป็นส่วนตัว",
    terms: "ข้อกำหนด",
    family: "Kumi Mail เป็นส่วนหนึ่งของผลิตภัณฑ์ในกลุ่ม Kumi โดย S.J Consulting Group Asia Company Limited",
    tag: "Kumi Mail",
  },
  zh: {
    sign_in: "登录",
    welcome: "欢迎",
    subtitle: "使用您的 Kumi Crew 电子邮件地址打开邮箱。",
    confirm: "继续之前，请先确认是您本人。",
    next: "下一步",
    need_help: "需要帮助？",
    private_window: "不是您的电脑？请使用无痕窗口登录。",
    change_account: "使用其他电子邮件地址",
    new_here: "首次使用 Kumi Mail？",
    create_account: "创建账号",
    help: "帮助",
    privacy: "隐私",
    terms: "条款",
    family: "Kumi Mail 是 Kumi 产品系列的一员，由 S.J Consulting Group Asia Company Limited 提供。",
    tag: "Kumi Mail",
  },
  "zh-TW": {
    sign_in: "登入",
    welcome: "歡迎",
    subtitle: "使用您的 Kumi Crew 電子郵件地址開啟信箱。",
    confirm: "繼續之前，請先確認是您本人。",
    next: "下一步",
    need_help: "需要協助？",
    private_window: "不是您的電腦？請使用無痕視窗登入。",
    change_account: "使用其他電子郵件地址",
    new_here: "第一次使用 Kumi Mail？",
    create_account: "建立帳號",
    help: "說明",
    privacy: "隱私權",
    terms: "條款",
    family: "Kumi Mail 是 Kumi 產品系列的一員，由 S.J Consulting Group Asia Company Limited 提供。",
    tag: "Kumi Mail",
  },
  ja: {
    sign_in: "サインイン",
    welcome: "ようこそ",
    subtitle: "Kumi Crew のメールアドレスでメールボックスを開きます。",
    confirm: "続けるには、ご本人であることを確認してください。",
    next: "次へ",
    need_help: "お困りですか？",
    private_window: "ご自分のパソコンではありませんか？プライベートウィンドウでサインインしてください。",
    change_account: "別のメールアドレスを使う",
    new_here: "Kumi Mail は初めてですか？",
    create_account: "アカウントを作成",
    help: "ヘルプ",
    privacy: "プライバシー",
    terms: "利用規約",
    family: "Kumi Mail は S.J Consulting Group Asia Company Limited が提供する Kumi ファミリーの製品です。",
    tag: "Kumi Mail",
  },
  ko: {
    sign_in: "로그인",
    welcome: "환영합니다",
    subtitle: "Kumi Crew 이메일 주소로 메일함을 여세요.",
    confirm: "계속하려면 먼저 본인인지 확인해 주세요.",
    next: "다음",
    need_help: "도움이 필요하세요?",
    private_window: "내 컴퓨터가 아닌가요? 시크릿 창에서 로그인하세요.",
    change_account: "다른 이메일 주소 사용",
    new_here: "Kumi Mail이 처음이신가요?",
    create_account: "계정 만들기",
    help: "도움말",
    privacy: "개인정보 보호",
    terms: "이용약관",
    family: "Kumi Mail은 S.J Consulting Group Asia Company Limited가 제공하는 Kumi 제품군입니다.",
    tag: "Kumi Mail",
  },
  vi: {
    sign_in: "Đăng nhập",
    welcome: "Chào mừng",
    subtitle: "Dùng địa chỉ email Kumi Crew của bạn để mở hộp thư.",
    confirm: "Để tiếp tục, trước tiên hãy xác nhận đó là bạn.",
    next: "Tiếp theo",
    need_help: "Cần trợ giúp?",
    private_window: "Không phải máy tính của bạn? Hãy đăng nhập bằng cửa sổ riêng tư.",
    change_account: "Dùng địa chỉ email khác",
    new_here: "Mới dùng Kumi Mail?",
    create_account: "Tạo tài khoản",
    help: "Trợ giúp",
    privacy: "Quyền riêng tư",
    terms: "Điều khoản",
    family: "Kumi Mail thuộc gia đình sản phẩm Kumi, của S.J Consulting Group Asia Company Limited.",
    tag: "Kumi Mail",
  },
  hi: {
    sign_in: "साइन इन करें",
    welcome: "स्वागत है",
    subtitle: "अपना मेल खोलने के लिए अपना Kumi Crew ईमेल पता इस्तेमाल करें।",
    confirm: "आगे बढ़ने के लिए, पहले पुष्टि करें कि यह आप ही हैं।",
    next: "आगे",
    need_help: "मदद चाहिए?",
    private_window: "यह आपका कंप्यूटर नहीं है? निजी विंडो में साइन इन करें।",
    change_account: "दूसरा ईमेल पता इस्तेमाल करें",
    new_here: "Kumi Mail पर नए हैं?",
    create_account: "खाता बनाएँ",
    help: "मदद",
    privacy: "गोपनीयता",
    terms: "शर्तें",
    family: "Kumi Mail, S.J Consulting Group Asia Company Limited के Kumi परिवार का हिस्सा है।",
    tag: "Kumi Mail",
  },
} as const;
type KumiKey = keyof typeof STRINGS.en;

export function useKumiT() {
  const locale = useLocale();
  const all = STRINGS as Record<string, Record<KumiKey, string>>;
  const table = all[locale] ?? all[locale.split("-")[0]] ?? STRINGS.en;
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

// The company in the family line opens its own website (29 December 2026).
const COMPANY = "S.J Consulting Group Asia Company Limited";
const COMPANY_URL = "https://sjconsultinggroup.com";

/** Under the card: the language on the left, the links on the right, and the family line below them. */
export function KumiLoginFooter() {
  const k = useKumiT();
  const p = useKumiPolicyT();
  const [before, after] = k("family").split(COMPANY);
  const locale = useLocale();
  const { helpUrl, loginPrivacyPolicyUrl, loginImprintUrl, programPoliciesUrl, loginWebsiteUrl } = useConfig();
  const links: Array<[string, string | undefined]> = [
    [k("help"), helpUrl && helpIn(helpUrl, locale)],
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
      <p className="kumi-login-family">{before}<a href={COMPANY_URL} target="_blank" rel="noopener noreferrer">{COMPANY}</a>{after}</p>
    </div>
  );
}

/** The step-one extras under the address: the private-window note. */
export function KumiEmailStepNote() {
  const k = useKumiT();
  return <p className="kumi-login-note">{k("private_window")}</p>;
}

/** The way to a sign-up page of your own. Hidden without SIGNUP_URL. */
export function KumiCreateAccount() {
  const k = useKumiT();
  const { signupUrl } = useConfig();
  if (!signupUrl) return null;
  return <p className="kumi-login-new"><span>{k("new_here")}</span><a href={signupUrl}>{k("create_account")}</a></p>;
}

/** The buttons row at the card's foot: a quiet link and the coral pill. */
export function KumiLoginActions({ step, busy, children, forgotUrl }: { step: KumiLoginStep; busy: boolean; children: ReactNode; forgotUrl?: string }) {
  const k = useKumiT();
  const { helpUrl } = useConfig();
  const locale = useLocale();
  const target = step === "email" ? helpUrl : forgotUrl;
  const quiet = target && helpIn(target, locale);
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
