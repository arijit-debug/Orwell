import { describe, expect, it } from "vitest"
import { PREFERENCIAS_QUE_VIAJAM } from "./preferenciasDaConta.js"

/** The text size is a choice of this device (1.4.16, F12): it never goes to the account. */
describe("preferenciasDaConta", () => {
  it("the text size is not among the preferences that travel", () => {
    expect(Object.keys(PREFERENCIAS_QUE_VIAJAM).sort()).toEqual(["cor", "densidade", "lingua", "silenciados"])
    expect(JSON.stringify(PREFERENCIAS_QUE_VIAJAM)).not.toMatch(/texto|tamanho|size/i)
  })
})
