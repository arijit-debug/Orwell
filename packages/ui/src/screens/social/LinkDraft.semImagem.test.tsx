import { afterEach, describe, expect, it, vi } from "vitest"
import { useState } from "react"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import type { EnclaveBridge, LinkCard } from "../../bridge.js"
import { BridgeContext } from "../../App.js"
import { LinkDraft } from "./LinkDraft.js"

/**
 * The feed draft under F14 (1.4.16): every link gets its card on its own.
 * `LinkDraft` already fetched by itself; these cases pin the two edges the
 * request names: a page with no image, and an address typed without "https".
 */
afterEach(() => {
  cleanup()
  hostPreview.mockReset()
})

const hostPreview = vi.fn<(url: string) => Promise<{ title?: string; image?: string }>>()
const bridge = { social: { linkPreview: hostPreview } } as unknown as EnclaveBridge

function Harness({ inicial, registo }: { inicial: LinkCard; registo: (link: LinkCard) => void }): React.JSX.Element {
  const [link, setLink] = useState(inicial)
  return (
    <BridgeContext.Provider value={bridge}>
      <LinkDraft
        link={link}
        onChange={(proximo) => {
          registo(proximo)
          setLink(proximo)
        }}
        onRemove={() => {}}
      />
    </BridgeContext.Provider>
  )
}

describe("LinkDraft: every link, on its own (1.4.16, F14)", () => {
  it("a page with no image keeps its title, with no thumbnail", async () => {
    hostPreview.mockResolvedValue({ title: "Só texto" })
    const visto: LinkCard[] = []
    render(<Harness inicial={{ url: "https://exemplo.pt/texto", kind: "link" }} registo={(l) => visto.push(l)} />)
    expect(await screen.findByDisplayValue("Só texto", {}, { timeout: 3000 })).toBeTruthy()
    expect(visto[visto.length - 1]).toEqual({ url: "https://exemplo.pt/texto", kind: "link", title: "Só texto" })
    expect(hostPreview).toHaveBeenCalledTimes(1)
  })

  it("an address typed without https is fetched too", async () => {
    hostPreview.mockResolvedValue({ title: "Sem esquema" })
    render(<Harness inicial={{ url: "exemplo.pt/artigo", kind: "link" }} registo={() => {}} />)
    expect(await screen.findByDisplayValue("Sem esquema", {}, { timeout: 3000 })).toBeTruthy()
    expect(hostPreview).toHaveBeenCalledWith("https://exemplo.pt/artigo")
  })

  it("a fetch that arrives after the address changed does not bring the old address back", async () => {
    // The caption replaces the card's address as the person goes on typing (F14 in the feed).
    let responder: (valor: { title?: string }) => void = () => {}
    hostPreview.mockReturnValueOnce(new Promise((resolver) => (responder = resolver)))
    hostPreview.mockReturnValue(new Promise(() => {}))
    const visto: LinkCard[] = []
    render(<Harness inicial={{ url: "https://exemplo.pt/um", kind: "link" }} registo={(l) => visto.push(l)} />)
    await vi.waitFor(() => expect(hostPreview).toHaveBeenCalledWith("https://exemplo.pt/um"), { timeout: 3000 })

    fireEvent.change(screen.getByDisplayValue("https://exemplo.pt/um"), { target: { value: "https://exemplo.pt/dois" } })
    await act(async () => responder({ title: "Do primeiro" }))

    expect(screen.getByDisplayValue("https://exemplo.pt/dois")).toBeTruthy()
    expect(screen.queryByDisplayValue("Do primeiro")).toBeNull()
    expect(visto.some((l) => l.title === "Do primeiro")).toBe(false)
  })
})
