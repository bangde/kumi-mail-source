"use client";

// Kumi Mail: what Kumi adds to the account menu. The language, one click from
// the picture (it is also in Settings), and on a phone the footer's links.
// Kumi-owned file: account-switcher.tsx only mounts it. See KUMI_CHANGES.md.

import { useEffect, useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Check, ChevronDown, FileText, Languages } from "@/components/icons";
import { KumiPoweredBy } from "@/components/kumi/kumi-footer";
import { useKumiLinks } from "@/components/kumi/strings";
import { languages } from "@/components/ui/language-switcher";
import { useConfig } from "@/hooks/use-config";
import { useIsDesktop } from "@/hooks/use-media-query";
import { cn } from "@/lib/cn";
import { useLocaleStore } from "@/stores/locale-store";

const ROW = "w-full flex items-center gap-2 px-3 py-2 pointer-coarse:min-h-11 text-sm text-start text-foreground hover:bg-muted transition-colors";

/** "Language: English", which unfolds the list of languages in the menu itself. */
export function KumiLanguageMenu() {
  const t = useTranslations("settings.language_region");
  const [open, setOpen] = useState(false);
  const listId = useId();
  const listRef = useRef<HTMLDivElement>(null);
  const choice = useLocaleStore((s) => s.locale) || "auto";
  const setLocale = useLocaleStore((s) => s.setLocale);
  // "Auto" says nothing about the page: the row names the language it is in.
  const active = useLocale();
  const shown = languages.find((lang) => lang.value === active)?.label ?? active;

  useEffect(() => {
    if (!open) return;
    const current = listRef.current?.querySelector<HTMLElement>('[aria-checked="true"]');
    current?.scrollIntoView?.({ block: "nearest" });
    current?.focus({ preventScroll: true });
  }, [open]);

  return (
    <div className="border-t border-border">
      <button
        type="button"
        role="menuitem"
        data-testid="account-language"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        onClick={() => setOpen(!open)}
        className={ROW}
      >
        <Languages className="w-4 h-4 shrink-0" aria-hidden="true" />
        <span>{t("language.label")}</span>
        <span className="ms-auto truncate text-muted-foreground" dir="auto">{shown}</span>
        <ChevronDown className={cn("w-3.5 h-3.5 shrink-0 text-muted-foreground transition-transform", open && "rotate-180")} aria-hidden="true" />
      </button>
      {open && (
        <div ref={listRef} id={listId} role="group" aria-label={t("language.label")} className="max-h-52 overflow-y-auto border-t border-border bg-muted/40 py-1">
          {languages.map((lang) => (
            <button
              key={lang.value}
              type="button"
              role="menuitemradio"
              aria-checked={lang.value === choice}
              data-locale={lang.value}
              onClick={() => { setLocale(lang.value); setOpen(false); }}
              className="w-full flex items-center gap-2 ps-9 pe-3 py-1.5 pointer-coarse:min-h-11 text-sm text-start text-foreground hover:bg-muted focus-visible:bg-muted transition-colors"
            >
              <span dir="auto" lang={lang.value === "auto" ? undefined : lang.value}>{lang.label}</span>
              {lang.value === choice && <Check className="ms-auto w-4 h-4 shrink-0 text-primary" aria-hidden="true" />}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

/** Privacy, Terms and Program Policies where the page has no footer. Help has its own row above. */
export function KumiPolicyMenuItems({ onSelect }: { onSelect: () => void }) {
  const isDesktop = useIsDesktop();
  const links = useKumiLinks().filter((link) => link.id !== "help");
  const { loginCompanyName, loginWebsiteUrl } = useConfig();
  if (isDesktop || links.length === 0) return null;
  return (
    <div className="border-t border-border py-1" data-testid="kumi-policy-menu">
      {links.map(({ id, label, href }) => (
        <a key={id} role="menuitem" href={href} target="_blank" rel="noopener noreferrer" onClick={onSelect} className={ROW}>
          <FileText className="w-4 h-4 shrink-0" aria-hidden="true" />
          <span>{label}</span>
        </a>
      ))}
      <div className="px-3 py-2 text-xs text-muted-foreground"><KumiPoweredBy name={loginCompanyName} href={loginWebsiteUrl} /></div>
    </div>
  );
}
