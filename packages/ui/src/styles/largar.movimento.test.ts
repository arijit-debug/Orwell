// @vitest-environment node
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

/** The drop zone (P4.2, 1.4.16) under reduced motion: it still moves, slower; never `none`. */
const css = readFileSync(fileURLToPath(new URL("./screens.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
const ms = (texto: string): number => Number(/(\d+)ms/.exec(texto)?.[1])
const inicio = css.indexOf(".zona-de-largar {")
const normal = /\.zona-de-largar\s*\{([^}]*)\}/.exec(css.slice(inicio))?.[1] ?? ""
const reduzido =
  /@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.zona-de-largar\s*\{([^}]*)\}/.exec(css.slice(inicio))?.[1] ?? ""

describe("the drop zone under reduced motion: nothing stops, it moves slower", () => {
  it("has a calm version, with !important, at least three times slower", () => {
    expect(normal).toMatch(/animation:\s*zona-de-largar-entra \d+ms/)
    expect(reduzido).toMatch(/animation:\s*zona-de-largar-entra-calma \d+ms[^;]*!important/)
    expect(reduzido).not.toMatch(/animation:\s*none/)
    expect(ms(reduzido)).toBeGreaterThanOrEqual(ms(normal) * 3)
  })
})
