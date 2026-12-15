// @vitest-environment node
import { readdirSync, readFileSync, statSync } from "node:fs"
import { join, relative } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"

/**
 * One source for the locale of dates, times and numbers (1.4.15): `documentLanguage`, through
 * `localeDaLingua` in `lib/format.ts`. Polish got Portuguese dates because five screens kept
 * their own two-way choice ("pt-PT" or "en-GB"). This fails when a non-test file in
 * `packages/ui/src` writes one of the three locales again, outside `documentLanguage.ts`
 * and the catalogues in `linguas/`. Comments do not count.
 */
const RAIZ = fileURLToPath(new URL(".", import.meta.url))
const PERMITIDOS = new Set(["documentLanguage.ts"])
const LOCALE = /["'`](pt-PT|en-GB|pl-PL)["'`]/

function ficheiros(pasta: string): string[] {
  return readdirSync(pasta).flatMap((nome) => {
    const caminho = join(pasta, nome)
    if (statSync(caminho).isDirectory()) return nome === "linguas" ? [] : ficheiros(caminho)
    return /\.tsx?$/.test(nome) && !/\.test\.tsx?$/.test(nome) ? [caminho] : []
  })
}

/** The code without comments; text in quotes stays as it is. Good enough for this check. */
function semComentarios(codigo: string): string {
  return codigo.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1")
}

describe("the locale has one source", () => {
  it("no file outside documentLanguage.ts and linguas/ writes a locale", () => {
    const lista = ficheiros(RAIZ)
    expect(lista.length).toBeGreaterThan(100)
    const culpados = lista
      .filter((caminho) => !PERMITIDOS.has(relative(RAIZ, caminho)))
      .filter((caminho) => LOCALE.test(semComentarios(readFileSync(caminho, "utf8"))))
      .map((caminho) => relative(RAIZ, caminho))
    expect(culpados, `files with a hardcoded locale (use localeDaLingua()):\n${culpados.join("\n")}`).toEqual([])
  })

  it("the guard sees a hardcoded locale and ignores one in a comment", () => {
    expect(LOCALE.test(semComentarios('const x = d.toLocaleDateString("pt-PT")'))).toBe(true)
    expect(LOCALE.test(semComentarios('// it was "pt-PT"\n/* and "en-GB" */ const y = 1'))).toBe(false)
  })
})
