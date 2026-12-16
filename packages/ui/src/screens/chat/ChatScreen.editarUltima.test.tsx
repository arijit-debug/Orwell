import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, screen } from "@testing-library/react"
import { strings } from "../../strings.js"
import { abrirConversa, caixaDaConversa as caixa, LAGAR } from "../../testes/conversaDeTeste.js"

/**
 * Arrow up in the empty box opens the edit dialog of the last own message
 * (P4.1, 1.4.16). The same dialog as the message menu; closing it gives the
 * focus back to the box.
 */

afterEach(cleanup)
beforeEach(() => localStorage.clear())

describe("ChatScreen: arrow up edits the last own message", { timeout: 60_000 }, () => {
  it("opens the edit dialog with the text of the last own message", async () => {
    const editar = vi.fn(async () => ({ ok: true }))
    await abrirConversa({ editMessage: editar })
    caixa().focus()
    fireEvent.keyDown(caixa(), { key: "ArrowUp" })
    const dialogo = await screen.findByRole("dialog")
    const campo = dialogo.querySelector("input") as HTMLInputElement
    expect(campo.value).toBe("a minha última")
    fireEvent.change(campo, { target: { value: "a minha última, corrigida" } })
    fireEvent.click(screen.getByRole("button", { name: strings.chat.messageEditSave }))
    expect(editar).toHaveBeenCalledWith(LAGAR, "m2", "a minha última, corrigida")
  })

  it("closing it gives the focus back to the box", async () => {
    await abrirConversa({ editMessage: vi.fn(async () => ({ ok: true })) })
    caixa().focus()
    fireEvent.keyDown(caixa(), { key: "ArrowUp" })
    const dialogo = await screen.findByRole("dialog")
    fireEvent.click(dialogo.querySelector(".sheet-actions button") as HTMLButtonElement)
    expect(screen.queryByRole("dialog")).toBeNull()
    await vi.waitFor(() => expect(document.activeElement).toBe(caixa()))
  })

  it("a host that cannot edit does nothing", async () => {
    await abrirConversa()
    caixa().focus()
    expect(fireEvent.keyDown(caixa(), { key: "ArrowUp" })).toBe(true)
    expect(screen.queryByRole("dialog")).toBeNull()
  })
})
