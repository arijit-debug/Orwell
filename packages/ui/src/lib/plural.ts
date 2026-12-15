/**
 * The Polish plural: three forms of the noun, chosen by the number.
 *
 * - `one`: exactly 1 ("1 pokój").
 * - `few`: a whole number that ends in 2, 3 or 4, except 12, 13 and 14
 *   ("2 pokoje", "24 pokoje", "102 pokoje").
 * - `many`: every other whole number, 0 included ("0 pokoi", "5 pokoi",
 *   "12 pokoi", "21 pokoi", "25 pokoi").
 *
 * A fraction takes `few`, which in Polish is the form a fraction reads with
 * ("1,5 godziny"). Negative numbers count by their size.
 *
 * Returns only the word: the number goes where the sentence wants it, e.g.
 * `${n} ${plural(n, "pokój", "pokoje", "pokoi")}`.
 */
export function plural(n: number, one: string, few: string, many: string): string {
  const abs = Math.abs(n)
  if (!Number.isInteger(abs)) return few
  if (abs === 1) return one
  const units = abs % 10
  const tens = abs % 100
  return units >= 2 && units <= 4 && (tens < 12 || tens > 14) ? few : many
}
