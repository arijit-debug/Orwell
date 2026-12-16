// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest"
import { CHAVE_DA_ORDEM_DO_EXPLORAR, guardarOrdemDoExplorar, lerOrdemDoExplorar } from "./ordemDoExplorar.js"
import { PREFERENCIAS_QUE_VIAJAM } from "./preferenciasDaConta.js"

afterEach(() => {
  vi.restoreAllMocks()
  localStorage.clear()
})

describe("the Explore sort, kept per device (1.4.16)", () => {
  it("reads the stored order", () => {
    expect(CHAVE_DA_ORDEM_DO_EXPLORAR).toBe("orwell:explorar:ordem")
    localStorage.setItem("orwell:explorar:ordem", "membros")
    expect(lerOrdemDoExplorar()).toBe("membros")
    guardarOrdemDoExplorar("novas")
    expect(localStorage.getItem("orwell:explorar:ordem")).toBe("novas")
    expect(lerOrdemDoExplorar()).toBe("novas")
  })

  it("an unknown value gives trending", () => {
    expect(lerOrdemDoExplorar()).toBe("tendencias")
    localStorage.setItem("orwell:explorar:ordem", "alfabetica")
    expect(lerOrdemDoExplorar()).toBe("tendencias")
  })

  it("a storage that throws gives trending and does not throw", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked")
    })
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked")
    })
    expect(lerOrdemDoExplorar()).toBe("tendencias")
    expect(() => guardarOrdemDoExplorar("membros")).not.toThrow()
  })

  it("the sort never travels to the account's other devices", () => {
    // Device A's choice stays on device A: the key is not a preference that travels.
    for (const chave of Object.values(PREFERENCIAS_QUE_VIAJAM)) expect(chave).not.toMatch(/explor|ordem/i)
  })
})
