import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { afterEach, describe, expect, it, vi } from "vitest"
import type { ExploreBridge, ExploreState } from "../../bridge.js"
import { strings } from "../../strings.js"
import { SeccaoConvites } from "./SeccaoConvites.js"

afterEach(cleanup)

function ponte(extra: Partial<ExploreBridge> = {}): ExploreBridge {
  return {
    available: async () => true,
    index: async () => ({ listings: [], rejected: 0 }),
    join: async () => "",
    canManage: async () => true,
    stateOf: async () => null,
    freeSlots: async () => 3,
    publish: vi.fn(async () => ({ ok: true })),
    withdraw: vi.fn(async () => ({ ok: true })),
    linkCreate: vi.fn(async () => "https://orwell.example/l/%21c#abc.def"),
    linkJoin: async () => "",
    linkRevoke: vi.fn(async () => ({ ok: true })),
    links: async () => [],
    report: async () => ({ ok: true }),
    ...extra,
  }
}

async function abrir(explore: ExploreBridge, exploreOn = true): Promise<void> {
  await act(async () => {
    render(<SeccaoConvites channel="!c:x" explore={explore} exploreOn={exploreOn} description="Sobre café" />)
  })
}

const texto = () => strings.explore

describe("the Invites tab: invite links and Explore (T57-T60, L-T25)", () => {
  it("T57: nothing for someone who may not manage the community", async () => {
    await abrir(ponte({ canManage: async () => false }))
    expect(screen.queryByText(texto().linksTitle)).toBeNull()
    expect(screen.queryByText(texto().toggle)).toBeNull()
  })

  it("L-T25: creates a link and shows it to copy", async () => {
    const explore = ponte()
    await abrir(explore)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: texto().linkCreate }))
    })
    // The warning is on screen before and after the link is made (point 6 of the Explore plan).
    expect(screen.getByText(texto().membersVisible)).toBeTruthy()
    expect(explore.linkCreate).toHaveBeenCalledWith("!c:x")
    expect((screen.getByRole("textbox", { name: texto().linksTitle }) as HTMLInputElement).value).toContain("/l/")
  })

  it("T58: turning on always opens the confirmation with the privacy text; Cancel publishes nothing; confirming publishes the description", async () => {
    const explore = ponte()
    await abrir(explore)
    expect(screen.getByText(texto().statePrivate)).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: texto().toggle }))
    })
    const folha = screen.getByRole("dialog", { name: texto().confirmTitle })
    // Each point, its first sentence in bold (1.4.13).
    for (const [primeira, resto] of texto().confirmPoints) {
      expect(folha.querySelector("li strong")).not.toBeNull()
      expect([...folha.querySelectorAll("li strong")].some((b) => b.textContent === primeira)).toBe(true)
      expect([...folha.querySelectorAll("li")].some((li) => li.textContent === (resto ? `${primeira} ${resto}` : primeira))).toBe(true)
    }
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: texto().cancel }))
    })
    expect(explore.publish).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: texto().toggle }))
    })
    // Make public stays off until the checkbox is ticked (1.4.13).
    const confirmar = screen.getByRole("button", { name: texto().makePublic }) as HTMLButtonElement
    const caixa = screen.getByRole("checkbox", { name: texto().confirmCheck }) as HTMLInputElement
    expect(caixa.checked).toBe(false)
    expect(confirmar.disabled).toBe(true)
    await act(async () => {
      fireEvent.click(confirmar)
    })
    expect(explore.publish).not.toHaveBeenCalled()
    await act(async () => {
      fireEvent.click(caixa)
    })
    expect(confirmar.disabled).toBe(false)
    await act(async () => {
      fireEvent.click(caixa)
    })
    expect(confirmar.disabled).toBe(true)
    await act(async () => {
      fireEvent.click(caixa)
    })
    await act(async () => {
      fireEvent.click(confirmar)
    })
    expect(explore.publish).toHaveBeenCalledWith("!c:x", { description: "Sobre café" })
  })

  it("T58b: the box is unticked again each time the sheet opens", async () => {
    await abrir(ponte())
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: texto().toggle }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole("checkbox", { name: texto().confirmCheck }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: texto().cancel }))
    })
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: texto().toggle }))
    })
    expect((screen.getByRole("checkbox", { name: texto().confirmCheck }) as HTMLInputElement).checked).toBe(false)
    expect((screen.getByRole("button", { name: texto().makePublic }) as HTMLButtonElement).disabled).toBe(true)
  })

  it("T58c: the approved wording, en-GB and pt-PT (1.4.13)", async () => {
    const { en } = await import("../../linguas/en.js")
    const { pt } = await import("../../linguas/pt.js")
    expect(en.explore!.confirmTitle).toBe("Before you make this community public")
    expect(en.explore!.confirmPoints!.map(([a, b]) => (b ? `${a} ${b}` : a))).toEqual([
      "Anyone can find it. The name, description, icon and approximate member count become public in Explore.",
      "Anyone with the invite link can see who the members are.",
      "Messages, rooms and calls stay end-to-end encrypted. Only the listing is public.",
      "No sexual content. Communities with sexual or sexually suggestive content cannot be listed in Explore. Listings that break this rule are removed, and repeated cases can lead to a ban.",
      "You are responsible for what the listing shows. Keep the name, description and icon suitable for everyone.",
    ])
    expect(en.explore!.confirmCheck).toBe("I understand, and this community has no sexual content.")
    expect([en.explore!.makePublic, en.explore!.cancel]).toEqual(["Make public", "Cancel"])
    expect(pt.explore.confirmTitle).toBe("Antes de tornares esta comunidade pública")
    expect(pt.explore.confirmPoints.map(([a, b]) => (b ? `${a} ${b}` : a))).toEqual([
      "Qualquer pessoa a pode encontrar. O nome, a descrição, o ícone e o número aproximado de membros ficam públicos no Explorar.",
      "Quem tiver o link de convite pode ver quem são os membros.",
      "As mensagens, as salas e as chamadas continuam cifradas de ponta a ponta. Só a ficha é pública.",
      "Sem conteúdo sexual. As comunidades com conteúdo sexual ou sexualmente sugestivo não podem aparecer no Explorar. As fichas que não cumpram esta regra são retiradas, e a repetição pode levar a um banimento.",
      "És responsável pelo que a ficha mostra. O nome, a descrição e o ícone têm de ser adequados para todos.",
    ])
    expect(pt.explore.confirmCheck).toBe("Percebo, e esta comunidade não tem conteúdo sexual.")
    expect([pt.explore.makePublic, pt.explore.cancel]).toEqual(["Tornar pública", "Cancelar"])
  })

  it("T59: the slots line; at the limit the switch is disabled with the 373 sentence", async () => {
    await abrir(ponte())
    expect(screen.getByText(texto().slots(1))).toBeTruthy()
    cleanup()
    await abrir(ponte({ freeSlots: async () => 0 }))
    expect((screen.getByRole("switch", { name: texto().toggle }) as HTMLInputElement).disabled).toBe(true)
    expect(screen.getByText(/373/)).toBeTruthy()
  })

  it("T60: turning off asks once and withdraws; hidden and contested states have their text", async () => {
    const publico: ExploreState = { estado: "visivel", signer: "@a:x", publicadoEm: Date.UTC(2026, 11, 8) }
    const explore = ponte({ stateOf: async () => publico })
    await abrir(explore)
    await act(async () => {
      fireEvent.click(screen.getByRole("switch", { name: texto().toggle }))
    })
    expect(screen.getByText(texto().removeConfirm)).toBeTruthy()
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: texto().remove }))
    })
    expect(explore.withdraw).toHaveBeenCalledWith("!c:x")
    cleanup()
    await abrir(ponte({ stateOf: async () => ({ ...publico, estado: "escondido" }) }))
    expect(screen.getByText(texto().stateHidden)).toBeTruthy()
    cleanup()
    await abrir(ponte({ stateOf: async () => ({ ...publico, estado: "contestado" }) }))
    expect(screen.getByText(texto().stateContested)).toBeTruthy()
  })

  it("without Explore on the server, only the invite links", async () => {
    await abrir(ponte(), false)
    expect(screen.getByText(texto().linksTitle)).toBeTruthy()
    expect(screen.queryByText(texto().toggle)).toBeNull()
  })
})
