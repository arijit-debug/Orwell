import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { applyPrefs, DEFAULT_PREFS, PREFS_KEY, readPrefs } from "./usePrefs.js"

/** The text size of this device (1.4.16, F12): four steps, Normal (1) by default. */
beforeEach(() => localStorage.clear())
afterEach(() => {
  delete document.documentElement.dataset.texto
})

describe("usePrefs: the text size", () => {
  it("Normal is the default", () => {
    expect(DEFAULT_PREFS.tamanhoDoTexto).toBe(1)
    expect(readPrefs().tamanhoDoTexto).toBe(1)
  })

  it("a stored size is read back", () => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ tamanhoDoTexto: 3, chosen: true }))
    expect(readPrefs().tamanhoDoTexto).toBe(3)
  })

  it.each([[4], [-1], [1.5], ["2"], [null]])("an unknown stored size gives Normal (%j)", (valor) => {
    localStorage.setItem(PREFS_KEY, JSON.stringify({ tamanhoDoTexto: valor, chosen: true }))
    expect(readPrefs().tamanhoDoTexto).toBe(1)
  })

  it("the size is written to the document", () => {
    applyPrefs({ ...DEFAULT_PREFS, tamanhoDoTexto: 2 })
    expect(document.documentElement.dataset.texto).toBe("2")
    applyPrefs({ ...DEFAULT_PREFS, tamanhoDoTexto: 0 })
    expect(document.documentElement.dataset.texto).toBe("0")
  })
})
