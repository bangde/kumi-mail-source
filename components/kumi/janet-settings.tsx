"use client";

// Kumi Mail: Settings > Privacy & security > Janet. The person's own switch,
// shown only where the admin allows Janet. The languages of kumi/messages; the others get English.

import { useState } from "react";
import { useLocale } from "next-intl";
import { SettingItem, SettingsSection, ToggleSwitch } from "@/components/settings/settings-section";
import { JANET_PLUGIN_ID, janetIsOffered, switchJanet, useJanetStatus } from "@/hooks/use-janet-status";
import { usePluginStore } from "@/stores/plugin-store";
import { toast } from "@/stores/toast-store";

const STRINGS = {
  en: {
    title: "Janet, your AI helper",
    label: "Use Janet in this mailbox",
    sent: "Janet can summarise emails and draft replies. When you press one of her buttons, she sends that email conversation to {names}.",
    own: "Janet can summarise emails and draft replies. The email stays on our own server.",
    adult: "Janet is for people aged 18 or over: by turning her on, you confirm that you are.",
    ai: "{name}'s AI",
    or: " or ",
    failed: "That did not work. Please try again.",
  },
  th: {
    title: "Janet ผู้ช่วย AI ของคุณ",
    label: "ใช้ Janet ในกล่องจดหมายนี้",
    sent: "Janet ช่วยสรุปอีเมลและร่างคำตอบได้ เมื่อคุณกดปุ่มของเธอ เธอจะส่งบทสนทนาอีเมลนั้นไปยัง {names}",
    own: "Janet ช่วยสรุปอีเมลและร่างคำตอบได้ อีเมลจะอยู่บนเซิร์ฟเวอร์ของเราเอง",
    adult: "Janet สำหรับผู้ที่มีอายุ 18 ปีขึ้นไป เมื่อเปิดใช้ คุณยืนยันว่ามีอายุถึงเกณฑ์",
    ai: "AI ของ {name}",
    or: " หรือ ",
    failed: "ไม่สำเร็จ กรุณาลองอีกครั้ง",
  },
  "zh": {
    title: "您的 AI 助手 Janet",
    label: "在此邮箱中使用 Janet",
    sent: "Janet 可以总结邮件和起草回复。当您按下她的按钮时，她会将该邮件对话发送给 {names}。",
    own: "Janet 可以总结邮件和起草回复。邮件会留在我们自己的服务器上。",
    adult: "Janet 仅供年满 18 岁的人士使用：开启即表示您确认已年满 18 岁。",
    ai: "{name} 的 AI",
    or: " 或 ",
    failed: "没有成功，请重试。",
  },
  "zh-TW": {
    title: "您的 AI 助手 Janet",
    label: "在此信箱中使用 Janet",
    sent: "Janet 可以摘要郵件和草擬回覆。當您按下她的按鈕時，她會將該郵件對話傳送給 {names}。",
    own: "Janet 可以摘要郵件和草擬回覆。郵件會留在我們自己的伺服器上。",
    adult: "Janet 僅供年滿 18 歲的人士使用：開啟即表示您確認已年滿 18 歲。",
    ai: "{name} 的 AI",
    or: " 或 ",
    failed: "沒有成功，請再試一次。",
  },
  "ja": {
    title: "AI アシスタントの Janet",
    label: "このメールボックスで Janet を使う",
    sent: "Janet はメールの要約と返信の下書きができます。Janet のボタンを押すと、そのメールの会話が {names} に送られます。",
    own: "Janet はメールの要約と返信の下書きができます。メールは当社のサーバーから外に出ません。",
    adult: "Janet は 18 歳以上の方が対象です。オンにすると、18 歳以上であることを確認したことになります。",
    ai: "{name} の AI",
    or: " または ",
    failed: "うまくいきませんでした。もう一度お試しください。",
  },
  "ko": {
    title: "AI 도우미 Janet",
    label: "이 메일함에서 Janet 사용",
    sent: "Janet은 메일을 요약하고 답장 초안을 쓸 수 있습니다. Janet의 버튼을 누르면 해당 메일 대화를 다음으로 보냅니다: {names}.",
    own: "Janet은 메일을 요약하고 답장 초안을 쓸 수 있습니다. 메일은 저희 서버에만 머무릅니다.",
    adult: "Janet은 만 18세 이상만 사용할 수 있습니다. 켜면 만 18세 이상임을 확인하는 것입니다.",
    ai: "{name}의 AI",
    or: " 또는 ",
    failed: "잘되지 않았습니다. 다시 시도해 주세요.",
  },
  "vi": {
    title: "Janet, trợ lý AI của bạn",
    label: "Dùng Janet trong hộp thư này",
    sent: "Janet có thể tóm tắt email và soạn thư trả lời. Khi bạn nhấn một trong các nút của cô ấy, cô ấy gửi cuộc trao đổi email đó đến {names}.",
    own: "Janet có thể tóm tắt email và soạn thư trả lời. Email vẫn nằm trên máy chủ của chúng tôi.",
    adult: "Janet dành cho người từ 18 tuổi trở lên: khi bật, bạn xác nhận mình đủ tuổi.",
    ai: "AI của {name}",
    or: " hoặc ",
    failed: "Không thực hiện được. Vui lòng thử lại.",
  },
  "hi": {
    title: "Janet, आपकी AI सहायक",
    label: "इस मेलबॉक्स में Janet इस्तेमाल करें",
    sent: "Janet ईमेल का सारांश बना सकती है और जवाब का मसौदा लिख सकती है। जब आप उसका कोई बटन दबाते हैं, तो वह ईमेल की वह बातचीत {names} को भेजती है।",
    own: "Janet ईमेल का सारांश बना सकती है और जवाब का मसौदा लिख सकती है। ईमेल हमारे अपने सर्वर पर ही रहता है।",
    adult: "Janet 18 साल या उससे ज़्यादा उम्र के लोगों के लिए है: उसे चालू करके आप पुष्टि करते हैं कि आप इतने बड़े हैं।",
    ai: "{name} के AI",
    or: " या ",
    failed: "यह नहीं हो सका। कृपया फिर कोशिश करें।",
  },
} as const;

export function JanetSettings() {
  const locale = useLocale();
  const all = STRINGS as Record<string, Record<keyof typeof STRINGS.en, string>>;
  const s = all[locale] ?? all[locale.split("-")[0]] ?? STRINGS.en;
  const plugin = usePluginStore((state) => state.plugins.find((p) => p.id === JANET_PLUGIN_ID));
  const status = useJanetStatus(Boolean(plugin), true);
  const [saving, setSaving] = useState(false);
  if (!plugin || !status || !janetIsOffered(status)) return null;

  const names = (status.to ?? []).map((name) => s.ai.replace("{name}", name)).join(s.or);
  const change = async (on: boolean) => {
    setSaving(true);
    try {
      await switchJanet(on);
      // Her panel is a plugin; one that was switched off on Add-ons comes back with her.
      if (on && !plugin.enabled) await usePluginStore.getState().enablePlugin(plugin.id);
    } catch {
      toast.error(s.failed);
    } finally {
      setSaving(false);
    }
  };
  return (
    <SettingsSection id="janet" title={s.title}>
      <SettingItem label={s.label} description={`${names ? s.sent.replace("{names}", names) : s.own} ${s.adult}`}>
        <ToggleSwitch checked={status.ai === "ready"} disabled={saving} onChange={(on) => void change(on)} ariaLabel={s.label} testId="janet-switch" />
      </SettingItem>
    </SettingsSection>
  );
}
