/**
 * The `<html lang>` of each language: the variant, not only the language.
 * English is British English, Portuguese is European Portuguese and Polish is
 * Poland's Polish. A screen
 * reader picks its voice by it, and the browser its spelling checker.
 *
 * No imports: the early script of the web (`lingua-cedo.ts`) uses it before
 * the catalogues load. The run-time switch is `keepDocumentLanguage.ts`.
 */
export function documentLanguage(lingua: "pt" | "en" | "pl"): "en-GB" | "pt-PT" | "pl-PL" {
  if (lingua === "pt") return "pt-PT"
  if (lingua === "pl") return "pl-PL"
  return "en-GB"
}
