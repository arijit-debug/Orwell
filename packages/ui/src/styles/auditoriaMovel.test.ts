import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import postcss from "postcss"
import { expect, it } from "vitest"

function regra(
  ficheiro: string,
  selector: string,
  contexto = "max-width: 640px",
): Map<string, string> | undefined {
  const folha = readFileSync(fileURLToPath(new URL(ficheiro, import.meta.url)), "utf8")
  let declaracoes: Map<string, string> | undefined
  postcss.parse(folha).walkRules((regra) => {
    const pai = regra.parent
    if (pai?.type !== "atrule" || !pai.params.includes(contexto) || !regra.selectors.includes(selector)) return
    const valores = new Map<string, string>()
    regra.walkDecls((declaracao) => {
      valores.set(declaracao.prop, declaracao.value)
    })
    declaracoes = valores
  })
  return declaracoes
}

it("H1 bounds Marketplace setup and keeps its footer inside the scrolling sheet", () => {
  const folha = "./marketplaceScreen.css"
  const painel = regra(folha, ".sheet.marketplace-dialog")
  expect(painel?.get("width")).toBe("100%")
  expect(painel?.get("height")).toBe("100%")
  expect(painel?.get("max-height")).toBe("100%")
  expect(painel?.get("overflow-y")).toBe("auto")
  expect(regra(folha, ".marketplace-dialog .sheet-body")?.get("min-height")).toBe("0")
  expect(regra("./overlays.css", ".sheet > .sheet-actions")?.get("position")).toBe("sticky")
  expect(regra("./overlays.css", ".overlay:has(> .sheet)")?.get("grid-template")).toBe(
    "minmax(0, 1fr) / minmax(0, 1fr)",
  )
})

it("M1 caps shared dialogs at the overlay's available size and lets actions wrap", () => {
  const folha = "./overlays.css"
  for (const selector of [".overlay:has(> .prompt)", ".overlay:has(> .sheet)"]) {
    expect(regra(folha, selector)?.get("grid-template")).toBe("minmax(0, 1fr) / minmax(0, 1fr)")
  }
  for (const selector of [".overlay > .prompt", ".overlay > .sheet"]) {
    const caixa = regra(folha, selector)
    expect(caixa?.get("max-height")).toBe("100%")
    expect(caixa?.get("max-width")).toBe("calc(100% - 2 * var(--space-5))")
    expect(caixa?.get("overflow-y")).toBe("auto")
  }
  expect(regra(folha, ".sheet > .sheet-body")?.get("min-height")).toBe("0")
  for (const selector of [".prompt-actions", ".sheet-actions"]) {
    expect(regra(folha, selector)?.get("flex-wrap")).toBe("wrap")
  }
})

it("M8 wraps Marketplace tabs and allows a long tab label to fit", () => {
  const folha = "./marketplaceScreen.css"
  expect(regra(folha, ".marketplace-tabs")?.get("flex-wrap")).toBe("wrap")
  expect(regra(folha, ".marketplace-tab")?.get("max-width")).toBe("100%")
  expect(regra(folha, ".marketplace-tab")?.get("overflow-wrap")).toBe("anywhere")
})

it("M9 gives Marketplace setup and Themes actions 44 px touch targets", () => {
  for (const selector of [
    ".marketplace-dialog .sheet-actions button",
    ".marketplace-photo-actions .file",
    ".marketplace-photo-actions button",
    ".marketplace-tile-tema .marketplace-tile-accao",
  ]) {
    const accao = regra("./marketplaceScreen.css", selector)
    expect(accao?.get("min-block-size"), selector).toBe("44px")
    expect(accao?.get("min-inline-size"), selector).toBe("44px")
  }
})

it("L3 keeps the paid hosting choice greyed out on a phone too (hosting is not available yet)", () => {
  const folha = "./marketplaceScreen.css"
  expect(regra(folha, ".marketplace-runtime.unavailable")?.get("opacity")).not.toBe("1")
})

it("L4 starts Featured tile text at a consistent offset below the icon row", () => {
  const tile = regra("./marketplaceScreen.css", ".marketplace-tile[data-bot]")
  expect(tile?.get("justify-content")).toBe("flex-start")
})

it("H1 and M1 let the entire sheet scroll when the keyboard leaves very little height", () => {
  const folha = "./overlays.css"
  const caixa = regra(folha, ".overlay:has(> .sheet)")
  expect(caixa?.get("container")).toBe("dialogo / size")
  const contexto = "dialogo (max-height: 15rem)"
  expect(regra(folha, ".overlay > .sheet > .sheet-body", contexto)?.get("overflow")).toBe("visible")
  expect(regra(folha, ".overlay > .sheet > .sheet-actions", contexto)?.get("position")).toBe("static")
})
