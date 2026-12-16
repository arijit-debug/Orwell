import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
// @ts-expect-error plain JavaScript script, no declarations.
import { SUITES, pacotesDoLaco } from "../../../scripts/gate-lib.mjs"

/**
 * One list of test suites, three places: CI (`.github/workflows/ci.yml`),
 * `npm test` (root `package.json`) and `npm run gate`. A package that runs in
 * one and not in another is a package that can go red without anyone seeing.
 */
const REPO = join(dirname(fileURLToPath(import.meta.url)), "../../..")

describe("CI and the gate", () => {
  it("CI, npm test and the gate run the same ten packages in the same order", () => {
    const ci = readFileSync(join(REPO, ".github/workflows/ci.yml"), "utf8")
    const passo = /- name: Test suites\n[\s\S]*?(?=\n {6}- name: )/.exec(ci)?.[0] ?? ""
    expect(passo, "the CI step \"Test suites\"").not.toBe("")
    const doCi = pacotesDoLaco(passo) as string[]

    const raiz = JSON.parse(readFileSync(join(REPO, "package.json"), "utf8")) as { scripts: { test: string } }
    const doTeste = pacotesDoLaco(raiz.scripts.test) as string[]

    expect(doTeste).toHaveLength(10)
    expect(SUITES).toEqual(doTeste)
    expect(doCi).toEqual(doTeste)
  })

  it("reads the package list of a shell loop", () => {
    expect(pacotesDoLaco('for pacote in a/b c/d; do vitest run --root "$pacote"; done')).toEqual(["a/b", "c/d"])
    expect(pacotesDoLaco("  for pacote in a/b c/d e/f\n  do\n")).toEqual(["a/b", "c/d", "e/f"])
    expect(pacotesDoLaco("no loop here")).toEqual([])
  })
})
