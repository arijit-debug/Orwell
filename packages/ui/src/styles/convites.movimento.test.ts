// @vitest-environment node
import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

/** The Invites tab (1.4.15) under reduced motion: the new link and a new row still come in, slower, with opacity only. */
const css = readFileSync(fileURLToPath(new URL("./convitesDaComunidade.css", import.meta.url)), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
const reduzido = /@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*)\}\s*$/.exec(css)?.[1] ?? ""
const ms = (texto: string): number => Number(/(\d+)ms/.exec(texto)?.[1])
const regra = (fonte: string, seletor: string): string => new RegExp(`${seletor.replace(".", "\\.")}\\s*\\{([^}]*)\\}`).exec(fonte)?.[1] ?? ""
const fotogramas = (nome: string): string => new RegExp(`@keyframes ${nome}\\s*\\{([\\s\\S]*?)\\n\\}`).exec(css)?.[1] ?? ""

describe("Invites tab under reduced motion: nothing stops, it moves slower", () => {
  it.each([".convites-novo", ".convite-linha"])("%s has a calm version, with !important, at least three times slower", (seletor) => {
    const calma = regra(reduzido, seletor)
    expect(calma).toMatch(/animation:\s*convites-entra-calma \d+ms[^;]*!important/)
    expect(calma).not.toMatch(/animation:\s*none/)
    expect(ms(calma)).toBeGreaterThanOrEqual(ms(regra(css, seletor)) * 3)
  })

  it("the calm version fades only: no movement", () => {
    const calma = fotogramas("convites-entra-calma")
    expect(calma).toMatch(/opacity/)
    expect(calma).not.toMatch(/transform/)
  })
})
