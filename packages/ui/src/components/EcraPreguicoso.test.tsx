// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { pageControl } from "../lib/reloadPage.js"
import { strings } from "../strings.js"
import { aPedido, EcraPreguicoso } from "./EcraPreguicoso.js"

afterEach(() => {
  cleanup()
  vi.restoreAllMocks()
})

function Ecra(): React.JSX.Element {
  return <h1>Ecrã carregado</h1>
}

/** A screen module whose `import()` the test settles by hand. */
function adiado(): { Componente: React.ComponentType; resolver: () => void; rejeitar: (e: Error) => void } {
  let resolver!: () => void
  let rejeitar!: (e: Error) => void
  const promessa = new Promise<{ default: typeof Ecra }>((ok, falha) => {
    resolver = () => ok({ default: Ecra })
    rejeitar = falha
  })
  return { Componente: aPedido(() => promessa), resolver, rejeitar }
}

describe("a screen loaded on demand (1.4.16, P20.1)", () => {
  it("shows the skeleton while the screen loads", async () => {
    const { Componente } = adiado()
    await act(async () => {
      render(
        <EcraPreguicoso>
          <Componente />
        </EcraPreguicoso>,
      )
    })
    const grelha = document.querySelector(".marketplace-grid") as HTMLElement
    expect(grelha.getAttribute("aria-busy")).toBe("true")
    expect(grelha.querySelectorAll(".explorar-esqueleto")).toHaveLength(3)
    expect(screen.queryByText("Ecrã carregado")).toBeNull()
  })

  it("shows the screen when it loads", async () => {
    const { Componente, resolver } = adiado()
    await act(async () => {
      render(
        <EcraPreguicoso>
          <Componente />
        </EcraPreguicoso>,
      )
    })
    await act(async () => {
      resolver()
    })
    expect(await screen.findByText("Ecrã carregado")).toBeTruthy()
    expect(document.querySelector(".explorar-esqueleto")).toBeNull()
  })

  it("a failed import shows Error 910 and Reload, and Reload reloads the page", async () => {
    const recarregar = vi.spyOn(pageControl, "reload").mockImplementation(() => {})
    vi.spyOn(console, "error").mockImplementation(() => {})
    const { Componente, rejeitar } = adiado()
    await act(async () => {
      render(
        <EcraPreguicoso>
          <Componente />
        </EcraPreguicoso>,
      )
    })
    await act(async () => {
      rejeitar(new TypeError("Failed to fetch dynamically imported module"))
    })
    expect(await screen.findByText("Erro 910")).toBeTruthy()
    expect(screen.getByText("Este ecrã não carregou. Recarrega o Orwell.")).toBeTruthy()
    fireEvent.click(screen.getByRole("button", { name: strings.errors.reload }))
    expect(recarregar).toHaveBeenCalledTimes(1)
  })

  it("an error inside the loaded screen is not Error 910: it goes to the app's own boundary", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {})
    function Partido(): React.JSX.Element {
      throw new Error("boom")
    }
    const Componente = aPedido(async () => ({ default: Partido }))
    let apanhado: unknown = null
    class Fora extends (await import("react")).Component<{ children: React.ReactNode }, { erro: unknown }> {
      override state = { erro: null as unknown }
      static getDerivedStateFromError(erro: unknown): { erro: unknown } {
        apanhado = erro
        return { erro }
      }
      override render(): React.ReactNode {
        return this.state.erro ? <p>fora</p> : this.props.children
      }
    }
    await act(async () => {
      render(
        <Fora>
          <EcraPreguicoso>
            <Componente />
          </EcraPreguicoso>
        </Fora>,
      )
    })
    expect(await screen.findByText("fora")).toBeTruthy()
    expect((apanhado as Error).message).toBe("boom")
    expect(screen.queryByText("Erro 910")).toBeNull()
  })
})
