// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { definirLingua, linguaActual } from "../../strings.js"
import { CampoDoTitulo } from "./CampoDoTitulo.js"

afterEach(cleanup)

describe("the title field of a post (1.4.16, F20)", () => {
  it("is a short placeholder, Title, and nothing that explains it (en and pt)", () => {
    const antes = linguaActual()
    try {
      for (const [lingua, rotulo] of [
        ["en", "Title"],
        ["pt", "Título"],
      ] as const) {
        definirLingua(lingua)
        render(<CampoDoTitulo valor="" onValor={() => {}} />)
        const campo = screen.getByRole("textbox", { name: rotulo })
        expect(campo.getAttribute("placeholder")).toBe(rotulo)
        expect(campo.getAttribute("title")).toBeNull()
        expect(campo.getAttribute("aria-describedby")).toBeNull()
        expect(document.body.textContent).toBe("")
        cleanup()
      }
    } finally {
      definirLingua(antes)
    }
  })

  it("takes 120 characters at most", () => {
    const onValor = vi.fn()
    render(<CampoDoTitulo valor="" onValor={onValor} />)
    const campo = screen.getByRole("textbox") as HTMLInputElement
    expect(campo.maxLength).toBe(120)
    fireEvent.change(campo, { target: { value: "Serra" } })
    expect(onValor).toHaveBeenCalledWith("Serra")
  })
})
