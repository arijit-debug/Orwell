import { afterEach, describe, expect, it } from "vitest"
import { definirLingua } from "../strings.js"
import { formatarDia, localeDaLingua } from "./format.js"

/**
 * Polish dates (1.4.15): the locale came from a two-way choice, and Polish got
 * Portuguese month names ("12 de dezembro de 2026"). Now it is `documentLanguage`.
 */
const AT = Date.UTC(2026, 11, 12, 12, 0)

afterEach(() => {
  definirLingua("pt")
})

describe("Polish dates", () => {
  it("the locale of each language is its document language", () => {
    for (const [lingua, locale] of [
      ["pt", "pt-PT"],
      ["en", "en-GB"],
      ["pl", "pl-PL"],
    ] as const) {
      definirLingua(lingua)
      expect(localeDaLingua()).toBe(locale)
    }
  })

  it("in Polish the month is Polish", () => {
    definirLingua("pl")
    const dia = formatarDia(AT)
    expect(dia).toContain("grudnia")
    expect(dia).not.toContain("dezembro")
    expect(new Date(AT).toLocaleDateString(localeDaLingua(), { weekday: "long" })).toBe("sobota")
  })
})
