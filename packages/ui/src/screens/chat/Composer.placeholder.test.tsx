import { readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { useState } from "react"
import { Composer } from "./Composer.js"
import type { EnclaveBridge } from "../../bridge.js"
import { BridgeContext } from "../../App.js"
import { strings } from "../../strings.js"

/**
 * The placeholder of the text box ends with an ellipsis when it does not fit
 * (1.4.16). At 320 px it was cut in the middle: in Firefox at
 * every size, in Chromium at "Very large". Firefox forces `white-space:
 * pre-wrap` and `overflow: visible` on a text area's `::placeholder`, so CSS
 * alone cannot put an ellipsis there: the box shortens the text it shows, and
 * keeps the whole text as its accessible name. jsdom has no layout, so the
 * width and the measure are given here; the pixels are in `e2e-text-size`.
 */
const bridge = { social: { linkPreview: vi.fn().mockRejectedValue(new Error("não")) } } as unknown as EnclaveBridge

function Harness(): React.JSX.Element {
  const [value, setValue] = useState("")
  return (
    <BridgeContext.Provider value={bridge}>
      <Composer connection="online" value={value} onChange={setValue} onSend={vi.fn()} />
    </BridgeContext.Provider>
  )
}

let largura = 0
beforeEach(() => {
  largura = 0
  vi.spyOn(HTMLTextAreaElement.prototype, "clientWidth", "get").mockImplementation(() => largura)
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockImplementation(
    () => ({ font: "", measureText: (texto: string) => ({ width: texto.length * 10 }) }) as unknown as CanvasRenderingContext2D,
  )
})
afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

describe("the text box's placeholder on a narrow screen", () => {
  it("fits: the whole text, and no extra name", () => {
    largura = 2000
    render(<Harness />)
    const caixa = screen.getByPlaceholderText(strings.chat.composerPlaceholder)
    expect(caixa.getAttribute("aria-label")).toBeNull()
  })

  it("does not fit: it ends with an ellipsis, and the name is still the whole text", () => {
    largura = 100
    render(<Harness />)
    const caixa = screen.getByRole("textbox", { name: strings.chat.composerPlaceholder })
    const visto = caixa.getAttribute("placeholder") ?? ""
    expect(visto.endsWith("…")).toBe(true)
    expect(visto.length * 10).toBeLessThanOrEqual(100)
    expect(strings.chat.composerPlaceholder.startsWith(visto.slice(0, -1))).toBe(true)
  })

  it("no layout (width 0): the whole text, as before", () => {
    render(<Harness />)
    expect(screen.getByPlaceholderText(strings.chat.composerPlaceholder)).toBeTruthy()
  })
})

describe("caixaDeEscrita.css: the placeholder on one line, with an ellipsis where the engine lets it", () => {
  const folha = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../styles/caixaDeEscrita.css"), "utf8").replace(/\/\*[\s\S]*?\*\//g, "")
  it("the box itself, while the placeholder shows: nowrap, hidden, ellipsis (Chromium and WebKit draw it from here)", () => {
    const regra = /\.chat-composer \.composer-line > textarea:placeholder-shown\s*\{([^}]*)\}/.exec(folha)?.[1] ?? ""
    expect(regra).toMatch(/white-space:\s*nowrap/)
    expect(regra).toMatch(/overflow:\s*hidden/)
    expect(regra).toMatch(/text-overflow:\s*ellipsis/)
    expect(regra).toMatch(/overflow-wrap:\s*normal/)
  })
})
