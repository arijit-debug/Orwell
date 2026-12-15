// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { ExploreBridge, ExploreListing } from "../../bridge.js"
import { Explorar } from "./Explorar.js"
import { inicialDe } from "./inicial.js"
import { definirLingua, linguaActual, strings } from "../../strings.js"

afterEach(cleanup)

function listing(canal: string, nome: string, descricao: string, membros: number, novos7d = 0, publicadoEm = 1): ExploreListing {
  return { canal, nome, descricao, membros, novos7d, publicadoEm, autor: "@a:x", anuncio: {}, segredo: "s", linkId: "l" }
}

function ponte(listings: ExploreListing[], extra: Partial<ExploreBridge> = {}): ExploreBridge {
  return {
    available: async () => true,
    index: vi.fn(async () => ({ listings, rejected: 0 })),
    join: vi.fn(async (l: ExploreListing) => l.canal),
    canManage: async () => false,
    stateOf: async () => null,
    freeSlots: async () => 4,
    publish: async () => ({ ok: true }),
    withdraw: async () => ({ ok: true }),
    linkCreate: async () => "",
    linkJoin: async () => "",
    linkRevoke: async () => ({ ok: true }),
    links: async () => [],
    report: async () => ({ ok: true }),
    ...extra,
  }
}

const LISTA = [listing("!a:x", "Café", "grãos", 10, 5, 3), listing("!b:x", "Xadrez", "jogos e café", 300, 1, 1), listing("!c:x", "Bicicletas", "", 50, 5, 2)]

async function abrir(explore: ExploreBridge, membro: (c: string) => boolean = () => false, onAbrir = vi.fn()) {
  await act(async () => {
    render(<Explorar explore={explore} isMember={membro} onOpen={onAbrir} />)
  })
  return onAbrir
}

describe("Explore screen (T48-T51)", () => {
  it("T48: cards show name, description and the approximate count (pt-PT in tests)", async () => {
    await abrir(ponte(LISTA))
    expect(screen.getByText("Café")).toBeTruthy()
    expect(screen.getByText("jogos e café")).toBeTruthy()
    expect(screen.getByText("Cerca de 300 membros")).toBeTruthy()
  })

  it("T48: an error shows the code and 'Try again', which reloads", async () => {
    const index = vi.fn().mockRejectedValueOnce(new Error("explore is not available on this server")).mockResolvedValue({ listings: LISTA, rejected: 0 })
    await abrir(ponte([], { index }))
    expect(screen.getByText(/371/)).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Tentar de novo" }))
    })
    expect(screen.getByText("Café")).toBeTruthy()
  })

  it("T49: search filters as typed (accents folded); the two empty states have their own text", async () => {
    await abrir(ponte(LISTA))
    const procura = screen.getByRole("searchbox", { name: "Procurar comunidades" })
    await act(async () => {
      fireEvent.change(procura, { target: { value: "cafe" } })
      await new Promise((r) => setTimeout(r, 200))
    })
    expect(screen.queryByText("Bicicletas")).toBeNull()
    expect(screen.getByText("Café")).toBeTruthy()
    await act(async () => {
      fireEvent.change(procura, { target: { value: "zzz" } })
      await new Promise((r) => setTimeout(r, 200))
    })
    expect(screen.getByText("Nenhuma comunidade corresponde")).toBeTruthy()
    cleanup()
    await abrir(ponte([]))
    expect(screen.getByText("Ainda não há comunidades públicas")).toBeTruthy()
  })

  it("T49: the sort is a radio group that moves with the arrow keys and changes the order", async () => {
    await abrir(ponte(LISTA))
    const nomes = () => screen.getAllByRole("heading", { level: 3 }).map((h) => h.textContent)
    expect(nomes()).toEqual(["Bicicletas", "Café", "Xadrez"])
    const tendencias = screen.getByRole("radio", { name: "Em alta" })
    await act(async () => {
      fireEvent.keyDown(tendencias, { key: "ArrowRight" })
    })
    expect(screen.getByRole("radio", { name: "Novas" }).getAttribute("aria-checked")).toBe("true")
    expect(nomes()).toEqual(["Café", "Bicicletas", "Xadrez"])
    await act(async () => {
      fireEvent.click(screen.getByRole("radio", { name: "Mais membros" }))
    })
    expect(nomes()).toEqual(["Xadrez", "Bicicletas", "Café"])
  })

  it("T50: the sheet offers Join, or Open when already a member; Join joins at once and opens", async () => {
    const explore = ponte(LISTA)
    const onAbrir = await abrir(explore, (c) => c === "!b:x")
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Café/ }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Entrar" }))
    })
    expect(explore.join).toHaveBeenCalledWith(LISTA[0])
    expect(onAbrir).toHaveBeenCalledWith("!a:x")
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Xadrez/ }))
    })
    expect(screen.getByRole("button", { name: "Abrir" })).toBeTruthy()
  })

  it("T51: the initial for a missing icon", () => {
    expect(inicialDe("café")).toBe("C")
    expect(inicialDe("  ")).toBe("?")
  })

  it("T64: Report from the sheet needs the good-faith box and sends the listing", async () => {
    const report = vi.fn(async () => ({ ok: true }))
    await abrir(ponte(LISTA, { report }))
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Café/ }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: strings.explore.report }))
    })
    const enviar = screen.getByRole("button", { name: strings.denunciar.enviar }) as HTMLButtonElement
    expect(enviar.disabled).toBe(true)
    await act(async () => {
      fireEvent.click(screen.getByRole("checkbox"))
    })
    await act(async () => {
      fireEvent.click(enviar)
    })
    expect(report).toHaveBeenCalledWith(LISTA[0], { motivo: 1, nota: "", boaFe: true })
    expect(screen.getByText(strings.denunciar.enviada)).toBeTruthy()
  })
})

describe("the official community in Explore (1.4.13)", () => {
  const OFICIAL = { canal: "!orwell:x", membros: 1234 }

  it("is first, marked official, with its name, description and count; Join subscribes and then opens it", async () => {
    const onEntrarNoOficial = vi.fn(async () => {})
    const onAbrir = vi.fn()
    await act(async () => {
      render(
        <Explorar
          explore={ponte(LISTA, { index: vi.fn(async () => ({ listings: LISTA, rejected: 0, oficial: OFICIAL })) })}
          isMember={() => false}
          onOpen={onAbrir}
          onEntrarNoOficial={onEntrarNoOficial}
        />,
      )
    })
    const cartoes = [...document.querySelectorAll(".marketplace-grid > li")]
    expect(cartoes[0]?.classList.contains("explorar-oficial")).toBe(true)
    const oficial = cartoes[0] as HTMLElement
    expect(oficial.textContent).toContain("Orwell")
    expect(oficial.textContent).toContain(strings.explore.oficialDescricao)
    expect(oficial.textContent).toContain("Cerca de 1234 membros")
    expect(oficial.querySelector(".selo-oficial")).not.toBeNull()
    // No report for it: the server is its authority.
    expect(oficial.textContent).not.toContain(strings.explore.report)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: `${strings.explore.join} Orwell` }))
    })
    expect(onEntrarNoOficial).toHaveBeenCalledTimes(1)
    expect(onAbrir).toHaveBeenCalledWith(OFICIAL.canal)
  })

  it("1.4.14: the card says it is the official community and no longer says it is public to everyone on the server (en and pt)", async () => {
    const antes = linguaActual()
    try {
      for (const [lingua, frase, proibidas] of [
        ["en", "The official Orwell community.", ["It is public", "everyone on this server"]],
        ["pt", "A comunidade oficial do Orwell.", ["É pública", "toda a gente neste servidor"]],
      ] as const) {
        definirLingua(lingua)
        await act(async () => {
          render(
            <Explorar
              explore={ponte(LISTA, { index: vi.fn(async () => ({ listings: LISTA, rejected: 0, oficial: OFICIAL })) })}
              isMember={() => false}
              onOpen={vi.fn()}
              onEntrarNoOficial={vi.fn(async () => {})}
            />,
          )
        })
        const cartao = document.querySelector(".explorar-oficial") as HTMLElement
        expect(cartao.querySelector(".explorar-descricao")?.textContent).toBe(frase)
        for (const proibida of proibidas) expect(cartao.textContent).not.toContain(proibida)
        cleanup()
      }
    } finally {
      definirLingua(antes)
    }
  })

  it("1.4.14: the card shows the official community's real icon, never a letter (from the index, or this account's own copy when it is a member)", async () => {
    const DO_INDICE = "data:image/png;base64,QUFB"
    const DO_COFRE = "data:image/png;base64,QkJC"
    const mostrar = async (oficial: { canal: string; membros: number; icone?: string }, iconFor?: (c: string) => string | undefined) => {
      cleanup()
      await act(async () => {
        render(
          <Explorar
            explore={ponte(LISTA, { index: vi.fn(async () => ({ listings: LISTA, rejected: 0, oficial })) })}
            isMember={() => iconFor !== undefined}
            onOpen={vi.fn()}
            onEntrarNoOficial={vi.fn(async () => {})}
            iconFor={iconFor}
          />,
        )
      })
      return document.querySelector(".explorar-oficial") as HTMLElement
    }
    let cartao = await mostrar({ ...OFICIAL, icone: DO_INDICE })
    expect(cartao.querySelector(".explorar-inicial")).toBeNull()
    expect(cartao.querySelector(".room-icon img")?.getAttribute("src")).toBe(DO_INDICE)
    // A member: the icon this account holds wins (it is the same banner, and already here).
    cartao = await mostrar({ ...OFICIAL, icone: DO_INDICE }, (c) => (c === OFICIAL.canal ? DO_COFRE : undefined))
    expect(cartao.querySelector(".room-icon img")?.getAttribute("src")).toBe(DO_COFRE)
    // No icon published anywhere: the Orwell mark, as on the rail, not the letter "O".
    cartao = await mostrar(OFICIAL)
    expect(cartao.querySelector(".explorar-inicial")).toBeNull()
    expect(cartao.querySelector(".room-icon.official svg")).not.toBeNull()
  })

  it("already a member: Open", async () => {
    const onAbrir = vi.fn()
    await act(async () => {
      render(
        <Explorar
          explore={ponte([], { index: vi.fn(async () => ({ listings: [], rejected: 0, oficial: OFICIAL })) })}
          isMember={(c) => c === OFICIAL.canal}
          onOpen={onAbrir}
          onEntrarNoOficial={vi.fn(async () => {})}
        />,
      )
    })
    fireEvent.click(screen.getByRole("button", { name: `${strings.explore.open} Orwell` }))
    expect(onAbrir).toHaveBeenCalledWith(OFICIAL.canal)
    // With no other listing, the empty line still says communities are private.
    expect(document.body.textContent).toContain(strings.explore.emptyBody)
  })

  it("a server without it, or a host that cannot join it: no official card", async () => {
    await abrir(ponte(LISTA))
    expect(document.querySelector(".explorar-oficial")).toBeNull()
    cleanup()
    await act(async () => {
      render(<Explorar explore={ponte(LISTA, { index: vi.fn(async () => ({ listings: LISTA, rejected: 0, oficial: OFICIAL })) })} isMember={() => false} onOpen={vi.fn()} />)
    })
    expect(document.querySelector(".explorar-oficial")).toBeNull()
  })
})
