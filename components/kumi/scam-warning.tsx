"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { AlertTriangle } from "@/components/icons";
import { cn } from "@/lib/cn";
import type { ContactCard, Email } from "@/lib/jmap/types";
import { emailKeyFor } from "@/lib/thread-utils";
import { scamWarning } from "@/lib/kumi/scam/scam-check";
import { useContactStore } from "@/stores/contact-store";
import { useSettingsStore } from "@/stores/settings-store";
import { useInternalMailDomains } from "@/components/email/external-sender-chip";
import { ReaderNotice, ReaderNoticeAction } from "@/components/email/reader-banners";
import { KUMI_SHELL } from "./flag";

const FIRST = 3;
const REAL_KEY = "kumi-scam-real";
const REAL_MAX = 500;

/** The messages this browser's user called real, so the warning stays away. */
function calledReal(): string[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(REAL_KEY) ?? "[]");
    return Array.isArray(list) ? list.filter((key): key is string => typeof key === "string") : [];
  } catch { return []; }
}
function rememberReal(key: string): void {
  try { localStorage.setItem(REAL_KEY, JSON.stringify([key, ...calledReal().filter((k) => k !== key)].slice(0, REAL_MAX))); } catch { /* private window: gone for now only */ }
}

// One set per loaded contact list: every message of a conversation asks.
const addressSets = new WeakMap<object, ReadonlySet<string>>();
const NOBODY: ReadonlySet<string> = new Set();
function addressesOf(contacts: ContactCard[] | undefined): ReadonlySet<string> {
  if (!contacts) return NOBODY;
  let set = addressSets.get(contacts);
  if (!set) {
    set = new Set(contacts.flatMap((c) => Object.values(c.emails ?? {}).map((e) => (e.address ?? "").trim().toLowerCase())).filter(Boolean));
    addressSets.set(contacts, set);
  }
  return set;
}

/**
 * Kumi Mail: "Be careful with this email", with the signs found by plain rules
 * (lib/kumi/scam). Off with Settings > Privacy & security > Scam protection.
 */
export function ScamWarning(props: { email: Email; padding?: string; onMoveToSpam?: () => void }) {
  const on = useSettingsStore((s) => s.scamWarnings);
  return KUMI_SHELL && on ? <Warning key={emailKeyFor(props.email)} {...props} /> : null;
}

function Warning({ email, padding = "px-6", onMoveToSpam }: { email: Email; padding?: string; onMoveToSpam?: () => void }) {
  const t = useTranslations("kumi_scam");
  const contacts = useContactStore((s) => s.contacts);
  const ownDomains = useInternalMailDomains(email.sourceClientAccountId);
  const key = emailKeyFor(email);
  const [real, setReal] = useState(() => calledReal().includes(key));
  const [all, setAll] = useState(false);
  const signs = useMemo(
    () => (real ? [] : scamWarning(email, { ownDomains, knownAddresses: addressesOf(contacts) })),
    // Read or starred replaces the email object; only its content needs another look.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [real, email.id, email.from, email.bodyValues, email.authenticationResults, ownDomains, contacts],
  );
  if (signs.length === 0) return null;
  const shown = all ? signs : signs.slice(0, FIRST);
  const more = signs.length - shown.length;
  return (
    <div className="isolate border-b border-warning/40 bg-warning/10" data-notice-bar="" data-plugin-list-avoid="">
      <div className={cn(padding, "py-1.5")}>
        <ReaderNotice icon={AlertTriangle} tone="warning" label={t("label")} testId="scam-warning">
          <span className="block font-medium">{t("title")}</span>
          <ul className="my-1 list-disc space-y-0.5 ps-4">
            {shown.map((sign) => <li key={sign.id} data-scam-sign={sign.id} className="break-words">{t(`signs.${sign.id}`, sign.values)}</li>)}
          </ul>
          {more > 0 && (
            <button type="button" onClick={() => setAll(true)} className="mb-1 underline underline-offset-2 hover:no-underline">{t("more", { count: more })}</button>
          )}
          <span className="block">{t("advice")}</span>
          <span className="-ms-3 mt-0.5 flex flex-wrap gap-x-1">
            {onMoveToSpam && <ReaderNoticeAction className="underline underline-offset-2 hover:no-underline" onClick={onMoveToSpam}>{t("spam")}</ReaderNoticeAction>}
            <ReaderNoticeAction className="underline underline-offset-2 hover:no-underline" onClick={() => { rememberReal(key); setReal(true); }}>{t("real")}</ReaderNoticeAction>
          </span>
        </ReaderNotice>
      </div>
    </div>
  );
}
