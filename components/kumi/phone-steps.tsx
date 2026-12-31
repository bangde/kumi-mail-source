"use client";

// Kumi Mail: the steps that install it on a phone or a computer, for Settings >
// Get the app and for the page its QR code opens. See KUMI_CHANGES.md.

import { useSyncExternalStore, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { useInstallOffer } from "@/components/kumi/install-offer";
import { Check, Download, MoreHorizontal, MoreVertical, Plus, Upload, type AppIcon } from "@/components/icons";

export type PhoneKind = "iphone" | "android";

/** The phone this browser runs on, or null on a computer. An iPad says it is a Mac, but has a touch screen. */
export function phoneKind(userAgent: string, touchPoints: number): PhoneKind | null {
  if (/android/i.test(userAgent)) return "android";
  if (/iphone|ipad|ipod/i.test(userAgent) || (/macintosh/i.test(userAgent) && touchPoints > 1)) return "iphone";
  return null;
}

export type ComputerBrowser = "chrome" | "edge" | "safari" | "other";

/** The browser of a computer, as far as its install steps differ. Opera and Firefox are "other". */
export function computerBrowser(userAgent: string): ComputerBrowser {
  if (/\bEdg\//.test(userAgent)) return "edge";
  if (/\bOPR\/|firefox/i.test(userAgent)) return "other";
  if (/\bChrome\//.test(userAgent)) return "chrome";
  return /macintosh/i.test(userAgent) && /\bSafari\//.test(userAgent) ? "safari" : "other";
}

const never = () => () => {};

/** Null on the server and in the first paint, then the phone. */
export function usePhoneKind(): PhoneKind | null {
  return useSyncExternalStore(never, () => phoneKind(navigator.userAgent, navigator.maxTouchPoints), () => null);
}

/** A button of the phone or the browser, as it looks there: its picture and its name. */
const key = (Icon: AppIcon) => function PhoneKey(chunks: ReactNode) {
  return (
    <span className="whitespace-nowrap font-semibold">
      <Icon aria-hidden="true" className="inline-block size-[1.15em] align-[-0.2em] me-1 text-primary" />
      {chunks}
    </span>
  );
};
export const PHONE_TAGS = {
  b: (chunks: ReactNode) => <strong className="font-semibold">{chunks}</strong>,
  share: key(Upload), more: key(MoreHorizontal), add: key(Plus), menu: key(MoreVertical), install: key(Download),
};

const STEPS = {
  iphone: ["iphone_open", "iphone_share", "iphone_add"],
  android: ["android_open", "android_menu", "android_add"],
} as const;

const COMPUTER_STEPS = {
  chrome: ["chrome_menu", "chrome_install"],
  edge: ["edge_menu", "edge_install"],
  safari: ["safari_menu", "safari_add"],
} as const;

type StepKey = (typeof STEPS)[PhoneKind][number] | (typeof COMPUTER_STEPS)[keyof typeof COMPUTER_STEPS][number] | "sign_in";

function StepList({ steps }: { steps: readonly StepKey[] }) {
  const t = useTranslations("kumi_phone");
  return (
    <ol className="space-y-3">
      {steps.map((step, i) => (
        <li key={step} className="flex gap-3 text-sm leading-6 text-foreground">
          <span aria-hidden="true" className="grid size-6 shrink-0 place-items-center rounded-full bg-primary/10 text-xs font-semibold text-primary">{i + 1}</span>
          <span className="min-w-0">{t.rich(step, PHONE_TAGS)}</span>
        </li>
      ))}
    </ol>
  );
}

/** On this computer: the browser's own install window where it offers one, otherwise this browser's steps. */
export function ComputerInstall({ address }: { address: string }) {
  const t = useTranslations("kumi_phone");
  const { done, install } = useInstallOffer(true);
  const browser = useSyncExternalStore(never, () => computerBrowser(navigator.userAgent), () => "other" as const);
  return (
    <section className="space-y-4 rounded-2xl border border-border p-5">
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <div>
          <h4 className="text-base font-semibold text-foreground">{t("computer")}</h4>
          <p className="mt-1 text-sm text-muted-foreground">{t("computer_intro")}</p>
        </div>
        {!done && install && <Button type="button" className="gap-2" onClick={install}><Download aria-hidden="true" />{t("install")}</Button>}
      </div>
      {done ? (
        <p role="status" className="flex items-center gap-2 text-sm font-medium text-foreground"><Check aria-hidden="true" className="size-5 shrink-0 text-primary" />{t("computer_done")}</p>
      ) : install ? null : browser === "other" ? (
        <p className="text-sm leading-6 text-foreground">{t.rich("other_browser", { address, b: PHONE_TAGS.b })}</p>
      ) : <StepList steps={COMPUTER_STEPS[browser]} />}
    </section>
  );
}

/** `here`: the reader is on that phone with the page open, so "Open the link" goes and "sign in" comes at the end. */
export function PhoneSteps({ kind, here = false }: { kind: PhoneKind; here?: boolean }) {
  const t = useTranslations("kumi_phone");
  const steps = here ? [...STEPS[kind].slice(1), "sign_in" as const] : STEPS[kind];
  return (
    <section className="rounded-2xl border border-border p-5">
      <h4 className="mb-4 text-base font-semibold text-foreground">{t(kind)}</h4>
      <StepList steps={steps} />
    </section>
  );
}
