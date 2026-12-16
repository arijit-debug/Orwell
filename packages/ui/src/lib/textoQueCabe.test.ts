import { describe, expect, it } from "vitest"
import { encurtarComReticencias } from "./textoQueCabe.js"

/** Ten pixels a character: easy to count. */
const medir = (texto: string): number => texto.length * 10

describe("encurtarComReticencias: the composer's placeholder on one line (1.4.16)", () => {
  it("a text that fits stays as it is", () => {
    expect(encurtarComReticencias("Escreve", 200, medir)).toBe("Escreve")
  })

  it("a text that does not fit ends with an ellipsis and fits", () => {
    const visto = encurtarComReticencias("Escreve uma mensagem para a sala", 120, medir)
    expect(visto.endsWith("…")).toBe(true)
    expect(medir(visto)).toBeLessThanOrEqual(120)
    expect("Escreve uma mensagem para a sala".startsWith(visto.slice(0, -1))).toBe(true)
  })

  it("takes as much of the text as fits, with no space before the ellipsis", () => {
    expect(encurtarComReticencias("Escreve uma mensagem", 120, medir)).toBe("Escreve uma…")
    expect(encurtarComReticencias("Escreve uma mensagem", 90, medir)).toBe("Escreve…")
  })

  it("no width (no layout, a test DOM) keeps the whole text", () => {
    expect(encurtarComReticencias("Escreve uma mensagem", 0, medir)).toBe("Escreve uma mensagem")
  })

  it("a box narrower than one letter shows only the ellipsis", () => {
    expect(encurtarComReticencias("Escreve", 12, medir)).toBe("…")
  })
})
