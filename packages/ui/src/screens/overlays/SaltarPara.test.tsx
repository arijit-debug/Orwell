import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { useState } from "react"
import { SaltarPara } from "./SaltarPara.js"
import type { Destino } from "../../lib/saltarPara.js"
import { strings } from "../../strings.js"

afterEach(cleanup)

const DESTINOS: Destino[] = [
  { tipo: "comunidade", chave: "c:!a", nome: "Lagar", canal: "!a" },
  { tipo: "sala", chave: "s:!a:", nome: "Geral", canal: "!a", room: "", comunidade: "Lagar" },
  { tipo: "sala", chave: "s:!a:obras", nome: "Obras", canal: "!a", room: "obras", comunidade: "Lagar" },
  { tipo: "pessoa", chave: "p:@ana", nome: "Ana", canal: "!dm", pessoa: "@ana" },
]

/** A button that opens the dialog, so focus has somewhere to come back to. */
function ComAbridor({ onIr }: { onIr: (destino: Destino) => void }) {
  const [aberto, setAberto] = useState(false)
  return (
    <>
      <button onClick={() => setAberto(true)}>abrir</button>
      {aberto && <SaltarPara destinos={DESTINOS} recentes={["s:!a:obras"]} onIr={onIr} onFechar={() => setAberto(false)} />}
    </>
  )
}

describe("SaltarPara", () => {
  it("combobox and listbox attributes are set", async () => {
    render(<SaltarPara destinos={DESTINOS} recentes={[]} onIr={() => {}} onFechar={() => {}} />)
    expect(screen.getByRole("dialog", { name: strings.saltar.titulo })).toBeTruthy()
    const campo = screen.getByRole("combobox", { name: strings.saltar.campo })
    expect(document.activeElement).toBe(campo)
    await userEvent.setup().type(campo, "a")
    const lista = screen.getByRole("listbox")
    expect(campo.getAttribute("aria-controls")).toBe(lista.id)
    expect(campo.getAttribute("aria-expanded")).toBe("true")
    expect(campo.getAttribute("aria-autocomplete")).toBe("list")
    const opcoes = screen.getAllByRole("option")
    expect(campo.getAttribute("aria-activedescendant")).toBe(opcoes[0]!.id)
    expect(opcoes[0]!.getAttribute("aria-selected")).toBe("true")
  })

  it("arrows move the choice and Enter opens it", async () => {
    const onIr = vi.fn()
    render(<SaltarPara destinos={DESTINOS} recentes={[]} onIr={onIr} onFechar={() => {}} />)
    const user = userEvent.setup()
    await user.type(screen.getByRole("combobox"), "a")
    // "Ana" (prefix), then "Lagar", "Geral" and "Obras" (in the middle).
    await user.keyboard("{ArrowDown}")
    expect(screen.getAllByRole("option")[1]!.getAttribute("aria-selected")).toBe("true")
    await user.keyboard("{ArrowDown}{ArrowUp}{ArrowUp}{ArrowUp}")
    // Wraps at the top.
    const opcoes = screen.getAllByRole("option")
    expect(opcoes[opcoes.length - 1]!.getAttribute("aria-selected")).toBe("true")
    await user.keyboard("{Enter}")
    expect(onIr).toHaveBeenCalledTimes(1)
    expect(onIr.mock.calls[0]![0]).toBe(DESTINOS.find((d) => d.chave === opcoes[opcoes.length - 1]!.dataset.chave))
  })

  it("Escape closes and gives the focus back", async () => {
    const user = userEvent.setup()
    render(<ComAbridor onIr={() => {}} />)
    const abrir = screen.getByRole("button", { name: "abrir" })
    await user.click(abrir)
    expect(document.activeElement).toBe(screen.getByRole("combobox"))
    await user.keyboard("{Escape}")
    expect(screen.queryByRole("dialog")).toBeNull()
    expect(document.activeElement).toBe(abrir)
  })

  it("the option says the community of a room", async () => {
    render(<SaltarPara destinos={DESTINOS} recentes={[]} onIr={() => {}} onFechar={() => {}} />)
    await userEvent.setup().type(screen.getByRole("combobox"), "obr")
    const [obras] = screen.getAllByRole("option")
    expect(obras!.textContent).toContain(strings.saltar.salaEm("Obras", "Lagar"))
    expect(obras!.textContent).toContain(strings.saltar.tipos.sala)
  })

  it("an empty field shows the recent ones under their heading", () => {
    render(<SaltarPara destinos={DESTINOS} recentes={["s:!a:obras"]} onIr={() => {}} onFechar={() => {}} />)
    expect(screen.getByText(strings.saltar.recentes)).toBeTruthy()
    expect(screen.getAllByRole("option")).toHaveLength(1)
  })

  it("nothing that matches says so", async () => {
    render(<SaltarPara destinos={DESTINOS} recentes={[]} onIr={() => {}} onFechar={() => {}} />)
    await userEvent.setup().type(screen.getByRole("combobox"), "zzz")
    expect(screen.queryAllByRole("option")).toHaveLength(0)
    expect(screen.getByText(strings.saltar.vazio)).toBeTruthy()
  })
})
