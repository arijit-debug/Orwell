import { afterEach, describe, expect, it } from "vitest"
import {
  CHAVE_DA_LINGUA,
  definirLingua,
  detectarLingua,
  escolherLingua,
  guardarPreferencia,
  linguaDoSistema,
  pickerLanguages,
  strings,
} from "./strings.js"
import { documentLanguage } from "./documentLanguage.js"

/**
 * Polish (1.4.14): Polish shows only when
 * the system is CLEARLY Polish. When in doubt, English.
 *
 * - The system opens Polish only when its FIRST language is `pl` or `pl-PL`.
 *   A Polish in second place, or any other first language, is English (or
 *   Portuguese, by its own rule).
 * - The picker offers "Polski" only on a Polish system, or to a person who
 *   already chose Polish.
 * - The explicit choice of the person always wins, once made.
 */

afterEach(() => {
  definirLingua("pt")
  localStorage.removeItem(CHAVE_DA_LINGUA)
  delete (navigator as unknown as Record<string, unknown>)["languages"]
})

describe("the system opens Polish only when it is clearly Polish", () => {
  it.each([
    [["pl"], "pl"],
    [["pl-PL"], "pl"],
    [["pl-PL", "en-US"], "pl"],
    [["PL-pl"], "pl"],
    [["pl_PL"], "pl"],
  ] as const)("system %j gives Polish", (sistema, esperada) => {
    expect(linguaDoSistema(sistema)).toBe(esperada)
    expect(escolherLingua({ doSistema: sistema })).toBe(esperada)
  })

  it.each([
    [["en-US", "pl"], "en"],
    [["en-GB", "pl-PL"], "en"],
    [["de-DE"], "en"],
    [["de-DE", "pl-PL"], "en"],
    [["fr"], "en"],
    [["pl-CZ"], "en"],
    [["pl-Latn-PL"], "en"],
    [[], "en"],
  ] as const)("system %j gives English: when in doubt, English", (sistema, esperada) => {
    expect(linguaDoSistema(sistema)).toBe(esperada)
    expect(escolherLingua({ doSistema: sistema })).toBe(esperada)
  })

  it("Portuguese keeps its own rule", () => {
    expect(linguaDoSistema(["pt-PT"])).toBe("pt")
    expect(linguaDoSistema(["pt-BR", "pl-PL"])).toBe("pt")
    expect(linguaDoSistema(["pl-PL", "pt-PT"])).toBe("pl")
  })

  it("a Polish browser opens Polish; an English one with Polish second opens English", () => {
    Object.defineProperty(navigator, "languages", { value: ["pl-PL", "pl"], configurable: true })
    expect(detectarLingua({ endereco: "http://localhost/app/" })).toBe("pl")
    Object.defineProperty(navigator, "languages", { value: ["en-US", "pl"], configurable: true })
    expect(detectarLingua({ endereco: "http://localhost/app/" })).toBe("en")
  })

  it("the host list (Electron) beats `navigator`", () => {
    Object.defineProperty(navigator, "languages", { value: ["en-US"], configurable: true })
    expect(detectarLingua({ endereco: "http://localhost/app/", sistema: ["pl-PL"] })).toBe("pl")
    expect(detectarLingua({ endereco: "http://localhost/app/", sistema: ["de-DE", "pl-PL"] })).toBe("en")
  })

  it("the stored choice beats the system, both ways", () => {
    Object.defineProperty(navigator, "languages", { value: ["pl-PL"], configurable: true })
    guardarPreferencia("en")
    expect(detectarLingua({ endereco: "http://localhost/app/" })).toBe("en")
    guardarPreferencia("pt")
    expect(detectarLingua({ endereco: "http://localhost/app/" })).toBe("pt")
    Object.defineProperty(navigator, "languages", { value: ["de-DE"], configurable: true })
    guardarPreferencia("pl")
    expect(detectarLingua({ endereco: "http://localhost/app/" })).toBe("pl")
  })

  it("the address can ask for Polish (the gate the scripts use)", () => {
    expect(escolherLingua({ doEndereco: "pl", guardada: "en" })).toBe("pl")
    expect(detectarLingua({ endereco: "http://localhost/app/?lingua=pl" })).toBe("pl")
  })
})

describe("the picker offers Polish only to whom it belongs", () => {
  const codigos = (lista: readonly { codigo: string }[]): string[] => lista.map((l) => l.codigo)

  it("on a system that is not Polish: Portuguese and English only", () => {
    expect(codigos(pickerLanguages({ system: ["de-DE"] }))).toEqual(["pt", "en"])
    expect(codigos(pickerLanguages({ system: ["en-US", "pl-PL"], saved: "auto", current: "en" }))).toEqual(["pt", "en"])
    expect(codigos(pickerLanguages({ system: ["pt-PT"], saved: "pt", current: "pt" }))).toEqual(["pt", "en"])
    expect(codigos(pickerLanguages())).toEqual(["pt", "en"])
  })

  it("on a Polish system: all three, each named in itself", () => {
    const lista = pickerLanguages({ system: ["pl-PL"] })
    expect(codigos(lista)).toEqual(["pt", "en", "pl"])
    expect(lista.find((l) => l.codigo === "pl")?.nome).toBe("Polski")
  })

  it("whoever already chose Polish keeps seeing it, on any system", () => {
    expect(codigos(pickerLanguages({ system: ["de-DE"], saved: "pl" }))).toContain("pl")
    expect(codigos(pickerLanguages({ system: ["de-DE"], current: "pl" }))).toContain("pl")
  })
})

describe("Polish on screen", () => {
  it("the `<html lang>` is pl-PL", () => {
    expect(documentLanguage("pl")).toBe("pl-PL")
  })

  it("definirLingua('pl') swaps the whole catalogue", () => {
    definirLingua("pl")
    expect(strings.common.close).toBe("Zamknij")
    expect(strings.menu.leave).toContain("społeczność")
    definirLingua("pt")
    expect(strings.common.close).toBe("Fechar")
  })
})
