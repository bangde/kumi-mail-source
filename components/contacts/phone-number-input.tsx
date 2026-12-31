"use client";

import { useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Input } from "@/components/ui/input";
import { SearchableSelect, type SearchableOption } from "@/components/ui/searchable-select";
import { cn } from "@/lib/cn";
import {
  callingCode, countryName, countryOfTimeZone, joinPhone, phoneCountries, phoneExample, splitPhone, withoutCode, type PhoneParts,
} from "@/lib/contacts/phone-number";

/** `country` is null until there is a number or a pick: the field then offers the country the computer is in. */
interface Shown { value: string; saved: string; country: string | null; text: string }

function show(value: string): Shown {
  const { country, text } = splitPhone(value);
  return { value, saved: value, country: value.trim() ? country : null, text };
}

/**
 * Kumi Mail: a phone number with its country code picked from a list. `value`
 * is the whole number ("+66 81 234 5678"). A number that has no code shows
 * "Code" and keeps it that way until someone picks a country, and a number
 * nobody changed goes back exactly as it was.
 */
export function PhoneNumberInput({ value, onChange, className, placeholder, ...input }: {
  value: string;
  onChange: (number: string) => void;
  id?: string;
  className?: string;
  /** Shown while no country is picked; else an example of the country's numbers is. */
  placeholder?: string;
  maxLength?: number;
  "aria-label"?: string;
  autoComplete?: string;
  "data-testid"?: string;
}) {
  const t = useTranslations("kumi_country_code");
  const locale = useLocale();
  const [shown, setShown] = useState(() => show(value));
  // Another number than the one typed here: a row above was removed, or settings came in.
  if (value !== shown.value) setShown(show(value));

  // Read after mount: the server has another clock.
  const [here, setHere] = useState("");
  useEffect(() => { setHere(countryOfTimeZone()); }, []);
  const country = shown.country ?? here;

  const options = useMemo<SearchableOption[]>(() => {
    const listed = [...phoneCountries()]
      .map((code) => ({
        value: code,
        label: countryName(code, locale),
        hint: callingCode(code),
        keywords: `${countryName(code, "en")} ${callingCode(code).slice(1)}`,
      }))
      .sort((a, b) => a.label.localeCompare(b.label, locale));
    // The country the person is in comes first; it is the one picked most.
    listed.sort((a, b) => Number(b.value === here) - Number(a.value === here));
    return [{ value: "", label: t("none") }, ...listed];
  }, [locale, here, t]);

  const change = (parts: PhoneParts) => {
    const before = splitPhone(shown.saved);
    const same = before.country === parts.country && before.text === parts.text;
    const next = same ? shown.saved : joinPhone(parts);
    setShown({ ...shown, ...parts, value: next });
    if (next !== value) onChange(next);
  };
  // As it will be saved: without the 0 that is only dialled inside the country.
  const tidy = (parts: PhoneParts): PhoneParts => {
    const saved = splitPhone(joinPhone(parts));
    return saved.country ? saved : parts;
  };

  const type = (text: string) => {
    const typed = splitPhone(text);
    // A whole number typed or pasted brings its own country.
    if (typed.country) change(typed);
    // "00..." and "*123#" are dialled as typed, whatever the country.
    else if (/^\s*(\*|#|00)/.test(text)) change({ country: "", text });
    else change({ country, text });
  };

  const pick = (picked: string) => {
    const parts = { country, text: shown.text };
    change(picked ? tidy({ ...parts, country: picked }) : withoutCode(parts));
  };

  const code = callingCode(country);
  return (
    <div className={cn("flex items-stretch", className)}>
      <SearchableSelect
        className="shrink-0"
        buttonClassName="h-full w-auto gap-1.5 whitespace-nowrap rounded-e-none border-e-0 border-input bg-transparent px-2.5"
        menuClassName="start-0 end-auto w-72"
        value={country}
        options={options}
        onSelect={pick}
        ariaLabel={`${t("country_code")}: ${code ? `${countryName(country, locale)} ${code}` : t("none")}`}
        searchLabel={t("search")}
        noMatchLabel={t("no_match")}
        renderValue={() => (code
          ? <span dir="ltr"><span className="text-muted-foreground">{country}</span> {code}</span>
          : <span className="text-muted-foreground">{t("code")}</span>)}
      />
      <Input
        {...input}
        type="tel"
        inputMode="tel"
        value={shown.text}
        onChange={(e) => type(e.target.value)}
        onBlur={() => { if (shown.value !== shown.saved && country) change(tidy({ country, text: shown.text })); }}
        placeholder={(country && phoneExample(country)) || placeholder}
        className="min-w-0 flex-1 rounded-s-none"
      />
    </div>
  );
}
