import { afterEach, describe, expect, it } from "vitest"
import { aplicarTemaCedo, PREFS_KEY } from "./tema-cedo.js"

/** The gate already has the chosen text size (1.4.16, F12): `aplicarTemaCedo` runs before the vault opens. */
afterEach(() => {
  delete document.documentElement.dataset.texto
  delete document.documentElement.dataset.theme
})

const guardado = (valor: unknown): Pick<Storage, "getItem"> => ({
  getItem: (chave: string) => (chave === PREFS_KEY ? JSON.stringify(valor) : null),
})

describe("tema-cedo: the text size", () => {
  it("the size is applied before the vault opens", () => {
    aplicarTemaCedo(guardado({ tema: "claro", tamanhoDoTexto: 3 }))
    expect(document.documentElement.dataset.texto).toBe("3")
    expect(document.documentElement.dataset.theme).toBe("claro")
  })

  it("nothing stored, junk or blocked storage give Normal", () => {
    aplicarTemaCedo({ getItem: () => null })
    expect(document.documentElement.dataset.texto).toBe("1")
    aplicarTemaCedo(guardado({ tamanhoDoTexto: 9 }))
    expect(document.documentElement.dataset.texto).toBe("1")
    aplicarTemaCedo({
      getItem: () => {
        throw new Error("blocked")
      },
    })
    expect(document.documentElement.dataset.texto).toBe("1")
  })
})
