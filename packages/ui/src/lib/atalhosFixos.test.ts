import { describe, expect, it } from "vitest"
import { ATALHOS_POR_OMISSAO } from "./atalhosDeVoz.js"
import { ATALHOS_DE_FORMATACAO } from "./atalhosDeFormatacao.js"
import { ATALHOS_FIXOS, COMBINACOES_RESERVADAS, atalhoFixoDe, combinacaoReservada } from "./atalhosFixos.js"

/**
 * The fixed shortcuts: one table, for the keyboard and for the list that shows
 * them. Held without a document, like `accaoDe` in `useAtalhos.test.ts`.
 */
describe("fixed shortcuts", () => {
  it("Mod+K is go to", () => {
    expect(atalhoFixoDe({ key: "k", ctrlKey: true })).toBe("saltarPara")
    expect(atalhoFixoDe({ key: "k", metaKey: true })).toBe("saltarPara")
    // Caps Lock on: the browser sends "K".
    expect(atalhoFixoDe({ key: "K", ctrlKey: true })).toBe("saltarPara")
    expect(atalhoFixoDe({ key: "k" })).toBeNull()
    expect(atalhoFixoDe({ key: "k", ctrlKey: true, shiftKey: true })).toBeNull()
    expect(atalhoFixoDe({ key: "k", ctrlKey: true, altKey: true })).toBeNull()
  })

  it("Alt and the arrows are still the room above and below", () => {
    expect(atalhoFixoDe({ key: "ArrowUp", altKey: true })).toBe("canalAnterior")
    expect(atalhoFixoDe({ key: "ArrowDown", altKey: true })).toBe("canalSeguinte")
    expect(atalhoFixoDe({ key: "ArrowUp" })).toBeNull()
    expect(atalhoFixoDe({ key: "ArrowUp", altKey: true, ctrlKey: true })).toBeNull()
  })

  it("no fixed shortcut collides with a formatting shortcut", () => {
    const formatacao = new Set(Object.values(ATALHOS_DE_FORMATACAO))
    for (const linha of ATALHOS_FIXOS) for (const combinacao of linha.combinacoes) expect(formatacao.has(combinacao)).toBe(false)
  })

  it("no fixed shortcut collides with a default voice shortcut", () => {
    const voz = new Set(Object.values(ATALHOS_POR_OMISSAO).filter((c): c is string => c !== null))
    for (const linha of ATALHOS_FIXOS) for (const combinacao of linha.combinacoes) expect(voz.has(combinacao)).toBe(false)
  })

  it("Escape is mark the room as read", () => {
    expect(atalhoFixoDe({ key: "Escape" })).toBe("marcarSalaLida")
    expect(atalhoFixoDe({ key: "Escape", ctrlKey: true })).toBeNull()
  })

  it("Shift and Escape is mark the community as read", () => {
    expect(atalhoFixoDe({ key: "Escape", shiftKey: true })).toBe("marcarComunidadeLida")
  })

  it("Mod and slash opens the list, with or without Shift", () => {
    expect(atalhoFixoDe({ key: "/", ctrlKey: true })).toBe("abrirAtalhos")
    expect(atalhoFixoDe({ key: "/", metaKey: true })).toBe("abrirAtalhos")
    // A Portuguese keyboard: "/" is Shift+7.
    expect(atalhoFixoDe({ key: "/", ctrlKey: true, shiftKey: true })).toBe("abrirAtalhos")
    expect(atalhoFixoDe({ key: "/" })).toBeNull()
  })

  it("Mod+K is reserved for the voice shortcuts; Mod+M is not", () => {
    expect(COMBINACOES_RESERVADAS).toContain("Mod+K")
    expect(combinacaoReservada("Mod+K")).toBe(true)
    expect(combinacaoReservada("Mod+Shift+M")).toBe(false)
  })
})
