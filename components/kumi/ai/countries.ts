/** Country names for the AI providers page. The settings hold ISO codes; people see names. */

/** Where Kumi Crew works: always shown first. */
export const HOME = ['HK', 'TH'] as const;

const names = new Intl.DisplayNames(['en'], { type: 'region' });
const SHORT: Record<string, string> = { HK: 'Hong Kong', MO: 'Macau', CN: 'China (mainland)', MM: 'Myanmar' };

export function countryName(code: string): string {
  if (SHORT[code]) return SHORT[code];
  try {
    return names.of(code) ?? code;
  } catch {
    return code;
  }
}

const CODES = {
  Asia: 'AF BD BN BT CN HK ID IN JP KG KH KP KR KZ LA LK MM MN MO MV MY NP PH PK SG TH TJ TL TM TW UZ VN',
  'Middle East': 'AE AM AZ BH GE IL IQ IR JO KW LB OM PS QA SA SY TR YE',
  Europe: 'AD AL AT BA BE BG BY CH CY CZ DE DK EE ES FI FO FR GB GG GI GR HR HU IE IM IS IT JE LI LT LU LV MC MD ME MK MT NL NO PL PT RO RS RU SE SI SK SM UA VA XK',
  Americas: 'AG AI AR AW BB BM BO BR BS BZ CA CL CO CR CU CW DM DO EC GD GL GT GY HN HT JM KN KY LC MX NI PA PE PR PY SR SV TC TT US UY VC VE VG',
  Africa: 'AO BF BI BJ BW CD CF CG CI CM CV DJ DZ EG ER ET GA GH GM GN GQ GW KE KM LR LS LY MA MG ML MR MU MW MZ NA NE NG RW SC SD SL SN SO SS ST SZ TD TG TN TZ UG ZA ZM ZW',
  Oceania: 'AU CK FJ FM KI MH NR NZ PG PW SB TO TV VU WS',
};

export const byName = (a: string, b: string) => countryName(a).localeCompare(countryName(b), 'en');
export const REGIONS: readonly (readonly [string, readonly string[]])[] = Object.entries(CODES).map(([region, codes]) => [region, codes.split(' ').sort(byName)] as const);
export const COUNTRIES: readonly string[] = REGIONS.flatMap(([, codes]) => codes).sort(byName);
const KNOWN = new Set(COUNTRIES);

/** Codes in the settings that no region holds, so a choice can always be seen and undone. */
export const unlisted = (codes: readonly string[]) => codes.filter((code) => !KNOWN.has(code));

const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();

export function findCountries(text: string): string[] {
  const wanted = plain(text.trim());
  return COUNTRIES.filter((code) => plain(countryName(code)).includes(wanted) || code.toLowerCase() === wanted);
}
