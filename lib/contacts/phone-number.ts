import {
  getCountries, getCountryCallingCode, getExampleNumber, parsePhoneNumberFromString, type CountryCode, type MetadataJson,
} from "libphonenumber-js/core";
import metadataJson from "libphonenumber-js/min/metadata";
import examples from "libphonenumber-js/mobile/examples";

/**
 * Kumi Mail: phone numbers with a country code. A number is stored as one
 * text, "+66 81 234 5678", which every phone and mail app reads; the form
 * shows it as a country and the rest.
 *
 * A number without a code is never given one here: which country it belongs
 * to is only known by the person who picks it.
 */

const metadata = metadataJson as unknown as MetadataJson;
/** Calling code to its countries, the main one first ("1": US, CA, ...). */
const COUNTRIES_OF_CODE = (metadataJson as unknown as { country_calling_codes: Record<string, string[]> }).country_calling_codes;

export interface PhoneParts {
  /** ISO code ("TH"), or "" for a number without a country code. */
  country: string;
  /** The number without its country code, as typed. */
  text: string;
}

let countries: ReadonlySet<string> | null = null;
export function phoneCountries(): ReadonlySet<string> {
  return (countries ??= new Set(getCountries(metadata)));
}

export function callingCode(country: string): string {
  return phoneCountries().has(country) ? `+${getCountryCallingCode(country as CountryCode, metadata)}` : "";
}

/** "+66 81 234 5678" as TH and "81 234 5678". Without a known code, the whole text and no country. */
export function splitPhone(number: string): PhoneParts {
  const none = { country: "", text: number };
  const start = /^\s*\+\s*/.exec(number);
  if (!start) return none;
  // No calling code is the start of another, so the first match is the code.
  let digits = "";
  for (let i = start[0].length; i < number.length && digits.length < 3; i++) {
    if (!/\d/.test(number[i])) {
      if (/[\s().-]/.test(number[i])) continue;
      return none;
    }
    digits += number[i];
    const main = COUNTRIES_OF_CODE[digits]?.[0];
    if (!main || !phoneCountries().has(main)) continue;
    // Several countries share +1, +7 or +44: the number itself says which.
    const country = parsePhoneNumberFromString(number, {}, metadata)?.country ?? main;
    return { country, text: number.slice(i + 1).replace(/^[\s.-]+/, "") };
  }
  return none;
}

/**
 * The number to save. A complete one is written the international way, so the
 * 0 dialled only inside the country goes ("081 234 5678" with TH is
 * "+66 81 234 5678"); anything else keeps what was typed behind the code.
 */
export function joinPhone({ country, text }: PhoneParts): string {
  const typed = text.trim();
  const code = callingCode(country);
  // "*123#" and "00..." are dialled as they are.
  if (!typed || !code || /^(\+|\*|#|00)/.test(typed)) return typed;
  const parsed = parsePhoneNumberFromString(typed, { defaultCountry: country as CountryCode }, metadata);
  if (!parsed || `+${parsed.countryCallingCode}` !== code) return `${code} ${typed}`;
  if (parsed.isValid() && parsed.nationalNumber.length >= 7) return parsed.formatInternational();
  // Half typed, very short, or a range this list doesn't know: as typed, but still without the home 0.
  const homeZero = parsed.isPossible() && typed.replace(/\D/g, "") === `0${parsed.nationalNumber}`;
  return `${code} ${homeZero ? parsed.nationalNumber : typed}`;
}

/** The parts once "No country code" is picked: the number as dialled inside its country ("081 234 5678"). */
export function withoutCode(parts: PhoneParts): PhoneParts {
  const parsed = parsePhoneNumberFromString(joinPhone(parts), {}, metadata);
  return { country: "", text: parsed?.isPossible() ? parsed.formatNational() : parts.text };
}

/** A stored number with a country code, spaced to be read, and its country. Any other number as stored. */
export function readablePhone(number: string): { text: string; country: string } {
  const parsed = /^\s*\+/.test(number) ? parsePhoneNumberFromString(number, {}, metadata) : undefined;
  if (!parsed?.isPossible()) return { text: number, country: "" };
  return { text: parsed.formatInternational(), country: parsed.country ?? "" };
}

/** A country's name in the UI language. */
export function countryName(country: string, locale: string): string {
  try {
    return new Intl.DisplayNames([locale], { type: "region" }).of(country) ?? country;
  } catch {
    return country;
  }
}

/** What a mobile number looks like behind the code ("81 234 5678"), for an empty field. */
export function phoneExample(country: string): string {
  if (!phoneCountries().has(country)) return "";
  const example = getExampleNumber(country as CountryCode, examples, metadata)?.formatInternational();
  return example ? splitPhone(example).text : "";
}

let ownCountry: string | undefined;
/** The country this computer's clock is set to, for a new number; "" when it can't be told. */
export function countryOfTimeZone(): string {
  if (ownCountry !== undefined) return ownCountry;
  ownCountry = "";
  try {
    const zone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    for (const country of phoneCountries()) {
      const locale = new Intl.Locale(`und-${country}`) as Intl.Locale & { getTimeZones?: () => string[] | undefined; timeZones?: string[] };
      if ((locale.getTimeZones?.() ?? locale.timeZones)?.includes(zone)) return (ownCountry = country);
    }
  } catch { /* an older browser: the person picks */ }
  return ownCountry;
}
