"use client";

// Kumi Mail: the page behind the QR code in Settings > Get the app. It says how
// to install Kumi Mail on the phone or computer it is opened on, and offers
// the browser's own install window where there is one. No sign-in needed.

import { useState, useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Download } from "@/components/icons";
import { Button } from "@/components/ui/button";
import { useInstallOffer } from "@/components/kumi/install-offer";
import { ComputerInstall, PhoneSteps, usePhoneKind, type PhoneKind } from "@/components/kumi/phone-steps";
import { useConfig } from "@/hooks/use-config";
import { Link } from "@/i18n/navigation";
import { getPathPrefix, withBasePath } from "@/lib/browser-navigation";

const never = () => () => {};

export function PhoneInstallPage() {
  const t = useTranslations("kumi_phone");
  const { appName, appLogoLightUrl, appLogoDarkUrl, isLoading } = useConfig();
  // The server draws the page before it knows the name and the logo, so the first paint here has to do the same.
  const mounted = useSyncExternalStore(never, () => true, () => false), named = mounted && !isLoading;
  const found = usePhoneKind();
  const [chosen, setChosen] = useState<PhoneKind | null>(null);
  const { install } = useInstallOffer(true);
  const phone = chosen ?? found, other = phone === "iphone" ? "android" : "iphone";
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-lg flex-col gap-5 bg-background px-5 py-8 text-foreground">
      <p className="flex min-h-8 items-center gap-2.5 text-lg font-semibold">
        {named && appLogoLightUrl && <img src={withBasePath(appLogoLightUrl)} alt="" className="size-8 dark:hidden" />}
        {named && appLogoDarkUrl && <img src={withBasePath(appLogoDarkUrl)} alt="" className="hidden size-8 dark:block" />}
        {named && appName}
      </p>
      <div className="space-y-1.5">
        <h1 className="text-2xl font-semibold">{t("page_title")}</h1>
        <p className="text-muted-foreground">{t("page_intro")}</p>
      </div>
      {phone && install && <Button type="button" size="lg" className="gap-2" onClick={install}><Download aria-hidden="true" />{t("install")}</Button>}
      {phone ? <PhoneSteps kind={phone} here /> : <>{mounted && <ComputerInstall address={`${window.location.host}${getPathPrefix()}/app`} />}<PhoneSteps kind="iphone" /><PhoneSteps kind="android" /></>}
      {phone && <p className="text-sm text-muted-foreground">{t("in_app")}</p>}
      {phone && <Button type="button" variant="outline" size="lg" onClick={() => setChosen(other)}>{t(`i_use_${other}`)}</Button>}
      <Link href="/" className="rounded-md py-2.5 text-center font-medium text-primary hover:underline">{t("open")}</Link>
    </main>
  );
}
