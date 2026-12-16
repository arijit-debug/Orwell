// @vitest-environment node
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

/**
 * The four text sizes (1.4.16, F12): each sets the six font tokens, and
 * Normal is the root's own values. The selector beats the Aurora root rule.
 */
const css = readFileSync(fileURLToPath(new URL("./tokens.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
const TOKENS = ["xs", "sm", "base", "md", "lg", "xl"] as const
const ESPERADO: Record<number, readonly number[]> = {
  0: [10, 11, 13, 14, 16, 20],
  1: [11, 12, 14, 15, 18, 22],
  2: [13, 14, 16, 17, 21, 25],
  3: [14, 16, 18, 20, 23, 29],
}

function bloco(passo: number): string {
  const re = new RegExp(`html\\[data-texto="${passo}"\\],\\s*html\\[data-texto="${passo}"\\]\\[data-theme\\]\\s*\\{([^}]*)\\}`)
  return re.exec(css)?.[1] ?? ""
}
const valor = (corpo: string, token: string): number => Number(new RegExp(`--font-${token}:\\s*(\\d+)px`).exec(corpo)?.[1])

describe("tokens.css: the text size", () => {
  it.each([0, 1, 2, 3])("each of the four sizes sets the six font tokens (%i)", (passo) => {
    const corpo = bloco(passo)
    expect(corpo, `the block for size ${passo}`).not.toBe("")
    expect(TOKENS.map((token) => valor(corpo, token))).toEqual(ESPERADO[passo])
  })

  it("Normal equals the root values", () => {
    const raiz = /:root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? ""
    expect(TOKENS.map((token) => valor(raiz, token))).toEqual(TOKENS.map((token) => valor(bloco(1), token)))
  })
})
