"use client";

// Kumi Mail: Settings > Get the app. Installing it on this computer, and a QR code that
// opens the steps on a phone (phone-install-page.tsx).

import { useTranslations } from "next-intl";
import { KumiQrCode } from "@/components/kumi/qr-code";
import { ComputerInstall, PHONE_TAGS, PhoneSteps, usePhoneKind } from "@/components/kumi/phone-steps";
import { getPathPrefix } from "@/lib/browser-navigation";

export function PhoneSettings() {
  const t = useTranslations("kumi_phone");
  const phone = usePhoneKind();
  // Without a language: the phone gets the page in its own.
  const link = `${window.location.origin}${getPathPrefix()}/app`, address = link.replace(/^https?:\/\//, "");
  return (
    <div className="@container space-y-4">
      <div>
        <h3 className="text-lg font-medium text-foreground">{t("title")}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{t("intro")}</p>
      </div>
      {phone ? <PhoneSteps kind={phone} here /> : (
        <>
          <ComputerInstall address={address} />
          <div className="flex flex-col items-center gap-6 rounded-2xl bg-primary/10 p-6 @lg:flex-row">
            <KumiQrCode text={link} label={t("qr_alt", { address })} className="size-52 shrink-0 rounded-xl" />
            <div className="space-y-3 text-foreground">
              <h4 className="text-lg font-semibold">{t("scan")}</h4>
              <p className="text-sm">{t("scan_next")}</p>
              <p className="text-sm text-muted-foreground">{t.rich("no_camera", { address, b: PHONE_TAGS.b })}</p>
            </div>
          </div>
          <div className="grid gap-4 @2xl:grid-cols-2">
            <PhoneSteps kind="iphone" />
            <PhoneSteps kind="android" />
          </div>
          <p className="text-sm text-muted-foreground">{t("safe")}</p>
        </>
      )}
    </div>
  );
}
