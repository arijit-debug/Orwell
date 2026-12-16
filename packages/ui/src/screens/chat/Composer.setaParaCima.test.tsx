import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { useState } from "react"
import type { EnclaveBridge } from "../../bridge.js"
import { BridgeContext } from "../../App.js"
import { Composer } from "./Composer.js"

afterEach(cleanup)

/**
 * Arrow up in an empty box edits the last own message (P4.1, 1.4.16).
 *
 * Only an empty box with nothing attached, outside an IME composition and with
 * no menu open. Everything else keeps the arrow it always had.
 */
const bridge = { social: { linkPreview: vi.fn().mockRejectedValue(new Error("no")) } } as unknown as EnclaveBridge

function Caixa({ inicial = "", onEditarUltima }: { inicial?: string; onEditarUltima: () => boolean }): React.JSX.Element {
  const [valor, setValor] = useState(inicial)
  return (
    <BridgeContext.Provider value={bridge}>
      <Composer
        connection="online"
        value={valor}
        onChange={setValor}
        onSend={vi.fn()}
        mentionable={[
          { address: "@ana:casa.pt", name: "Ana" },
          { address: "@bruno:casa.pt", name: "Bruno" },
        ]}
        onEditarUltima={onEditarUltima}
      />
    </BridgeContext.Provider>
  )
}

const caixa = (): HTMLTextAreaElement => document.querySelector<HTMLTextAreaElement>(".chat-composer textarea")!

describe("Composer: arrow up edits the last message", () => {
  it("arrow up in an empty box asks to edit the last message", () => {
    const editar = vi.fn(() => true)
    render(<Caixa onEditarUltima={editar} />)
    const evento = fireEvent.keyDown(caixa(), { key: "ArrowUp" })
    expect(editar).toHaveBeenCalledTimes(1)
    // Taken: the default (the caret going home) is prevented.
    expect(evento).toBe(false)
  })

  it("an answer of false leaves the arrow alone", () => {
    const editar = vi.fn(() => false)
    render(<Caixa onEditarUltima={editar} />)
    expect(fireEvent.keyDown(caixa(), { key: "ArrowUp" })).toBe(true)
    expect(editar).toHaveBeenCalledTimes(1)
  })

  it("with text, it does not", () => {
    const editar = vi.fn(() => true)
    render(<Caixa inicial="half a sentence" onEditarUltima={editar} />)
    expect(fireEvent.keyDown(caixa(), { key: "ArrowUp" })).toBe(true)
    expect(editar).not.toHaveBeenCalled()
  })

  it("with an attachment, it does not", async () => {
    const editar = vi.fn(() => true)
    const { container } = render(<Caixa onEditarUltima={editar} />)
    const campo = [...container.querySelectorAll<HTMLInputElement>('input[type="file"]')].find((c) => !c.accept)!
    fireEvent.change(campo, { target: { files: [new File([new Uint8Array([1, 2, 3])], "notes.txt", { type: "text/plain" })] } })
    await waitFor(() => expect(container.querySelector(".composer-files")).toBeTruthy())
    fireEvent.keyDown(caixa(), { key: "ArrowUp" })
    expect(editar).not.toHaveBeenCalled()
  })

  it("with the command list open, it moves the list", () => {
    const editar = vi.fn(() => true)
    render(<Caixa onEditarUltima={editar} />)
    fireEvent.change(caixa(), { target: { value: "/" } })
    const opcoes = (): HTMLElement[] => screen.getAllByRole("option")
    const antes = opcoes().findIndex((o) => o.getAttribute("aria-selected") === "true")
    fireEvent.keyDown(caixa(), { key: "ArrowUp" })
    const depois = opcoes().findIndex((o) => o.getAttribute("aria-selected") === "true")
    expect(depois).not.toBe(antes)
    expect(editar).not.toHaveBeenCalled()
  })

  it("with the mention menu open, it moves the menu", () => {
    const editar = vi.fn(() => true)
    render(<Caixa onEditarUltima={editar} />)
    fireEvent.change(caixa(), { target: { value: "@", selectionStart: 1, selectionEnd: 1 } })
    const opcoes = (): HTMLElement[] => screen.getAllByRole("option")
    const antes = opcoes().findIndex((o) => o.getAttribute("aria-selected") === "true")
    fireEvent.keyDown(caixa(), { key: "ArrowUp" })
    const depois = opcoes().findIndex((o) => o.getAttribute("aria-selected") === "true")
    expect(depois).not.toBe(antes)
    expect(editar).not.toHaveBeenCalled()
  })

  it("Alt and arrow up is not taken", () => {
    const editar = vi.fn(() => true)
    render(<Caixa onEditarUltima={editar} />)
    expect(fireEvent.keyDown(caixa(), { key: "ArrowUp", altKey: true })).toBe(true)
    fireEvent.keyDown(caixa(), { key: "ArrowUp", shiftKey: true })
    fireEvent.keyDown(caixa(), { key: "ArrowUp", ctrlKey: true })
    fireEvent.keyDown(caixa(), { key: "ArrowUp", metaKey: true })
    expect(editar).not.toHaveBeenCalled()
  })

  it("during IME composition, it does not", () => {
    const editar = vi.fn(() => true)
    render(<Caixa onEditarUltima={editar} />)
    fireEvent.keyDown(caixa(), { key: "ArrowUp", isComposing: true })
    fireEvent.keyDown(caixa(), { key: "ArrowUp", keyCode: 229 })
    expect(editar).not.toHaveBeenCalled()
  })
})
