/**
 * Whether what was typed in a search is part of a phone number, however
 * either is spaced. The 0 dialled inside a country is not in a number with a
 * country code, so "081 234" finds "+66 81 234 5678". (Kumi Mail)
 */
export function phoneMatches(query: string, number: string | null | undefined): boolean {
  if (!number || !/^[\d\s()+./-]+$/.test(query)) return false;
  const digits = query.replace(/\D/g, "").replace(/^0+/, "");
  return digits.length >= 3 && number.replace(/\D/g, "").includes(digits);
}
