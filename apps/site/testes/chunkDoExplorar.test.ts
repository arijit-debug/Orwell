import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterEach, describe, expect, it } from "vitest"
// @ts-expect-error plain JavaScript script, no declarations: it is run by `node`.
import { verificarChunkDoExplorar } from "../../../scripts/verificar-chunk-do-explorar.mjs"

/**
 * Explore loaded on demand (1.4.16, P20.1): after `npm run build`, the Explore
 * screen is its own chunk. The check reads `apps/web/dist/assets`: a JS file that
 * is not the index holds `explorar-cartao`, and the index does not.
 */
const pastas: string[] = []
afterEach(() => {
  for (const p of pastas.splice(0)) rmSync(p, { recursive: true, force: true })
})

function dist(ficheiros: Record<string, string>): string {
  const raiz = mkdtempSync(join(tmpdir(), "chunk-explorar-"))
  pastas.push(raiz)
  mkdirSync(join(raiz, "assets"))
  for (const [nome, conteudo] of Object.entries(ficheiros)) writeFileSync(join(raiz, "assets", nome), conteudo)
  return raiz
}

describe("the Explore chunk check", () => {
  it("passes when a chunk that is not the index holds the Explore screen", () => {
    const r = verificarChunkDoExplorar(dist({ "index-a1.js": "app", "Explorar-b2.js": 'className:"explorar-cartao"' }))
    expect(r.ok).toBe(true)
    expect(r.chunk).toBe("Explorar-b2.js")
  })

  it("fails when the index holds it (a static import is left somewhere)", () => {
    const r = verificarChunkDoExplorar(dist({ "index-a1.js": 'className:"explorar-cartao"', "Explorar-b2.js": 'className:"explorar-cartao"' }))
    expect(r.ok).toBe(false)
    expect(r.motivo).toMatch(/index/)
  })

  it("fails when no chunk holds it, or there is no build", () => {
    expect(verificarChunkDoExplorar(dist({ "index-a1.js": "app" })).ok).toBe(false)
    expect(verificarChunkDoExplorar(join(tmpdir(), "nao-existe-de-todo")).ok).toBe(false)
  })
})
