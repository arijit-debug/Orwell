import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { useState } from "react"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { EnclaveBridge } from "../../bridge.js"
import type { SocialDraft } from "../../types.js"
import { BridgeContext } from "../../App.js"
import { ToastProvider } from "../../components/Toast.js"
import { ConfirmarProvider } from "../../hooks/useConfirmar.js"
import { strings } from "../../strings.js"
import { chaveDaVista } from "../../lib/vistaDoFeed.js"
import { Social } from "./Social.js"

/**
 * F14 in the feed (1.4.16): a link written in the caption gets its card on its
 * own, by the same path as the chat box. The writer's host fetches it once;
 * the card travels inside the post; the page itself never asks the site.
 */
const hostPreview = vi.fn<(url: string) => Promise<{ title?: string; image?: string }>>()
const post = vi.fn<(...args: unknown[]) => Promise<{ ok: boolean }>>()
const bridge = {
  social: {
    post,
    edit: vi.fn().mockResolvedValue({ ok: true }),
    remove: vi.fn().mockResolvedValue({ ok: true }),
    react: vi.fn().mockResolvedValue({ ok: true }),
    comment: vi.fn().mockResolvedValue({ ok: true }),
    removeComment: vi.fn().mockResolvedValue({ ok: true }),
    linkPreview: hostPreview,
  },
} as unknown as EnclaveBridge

const pedidosDaPagina = vi.fn()

beforeEach(() => {
  localStorage.setItem(chaveDaVista("@me:s"), "lista")
  post.mockResolvedValue({ ok: true })
  vi.stubGlobal("fetch", pedidosDaPagina)
})
afterEach(() => {
  cleanup()
  hostPreview.mockReset()
  post.mockReset()
  pedidosDaPagina.mockReset()
  vi.unstubAllGlobals()
})

let ultimoRascunho: SocialDraft | null = null

function Harness({ rascunho }: { rascunho?: SocialDraft }): React.JSX.Element {
  const [draft, setDraft] = useState<SocialDraft>(rascunho ?? { caption: "", images: [], links: [] })
  ultimoRascunho = draft
  return (
    <BridgeContext.Provider value={bridge}>
      <ToastProvider>
        <ConfirmarProvider>
          <Social
            circleSize={0}
            feed={[]}
            messages={[]}
            me="@me:s"
            connection="online"
            connectionDetail={null}
            nameFor={(sender) => sender}
            directory={new Map()}
            draft={draft}
            onDraft={(patch) => setDraft((current) => ({ ...current, ...patch }))}
          />
        </ConfirmarProvider>
      </ToastProvider>
    </BridgeContext.Provider>
  )
}

const legenda = (): HTMLElement => screen.getByRole("textbox", { name: strings.social.placeholder })
/** The card's address fields: one per card in the draft. */
const enderecos = (): HTMLInputElement[] => screen.queryAllByPlaceholderText<HTMLInputElement>(strings.linkCard.urlPlaceholder)

describe("Social: a link in the caption gets its card on its own (1.4.16, F14)", () => {
  it("the card is born with the address and the host fetches it once, with no tap and no request from the page", async () => {
    hostPreview.mockResolvedValue({ title: "Um artigo" })
    const user = userEvent.setup()
    render(<Harness />)

    await user.type(legenda(), "vejam isto https://exemplo.pt/artigo")

    expect(enderecos().map((campo) => campo.value)).toEqual(["https://exemplo.pt/artigo"])
    expect(await screen.findByDisplayValue("Um artigo", {}, { timeout: 3000 })).toBeTruthy()
    expect(hostPreview).toHaveBeenCalledExactlyOnceWith("https://exemplo.pt/artigo")
    expect(pedidosDaPagina).not.toHaveBeenCalled()
  })

  it("an address typed letter by letter makes one card and one fetch, for the whole address", async () => {
    hostPreview.mockResolvedValue({ title: "Fim" })
    const user = userEvent.setup()
    render(<Harness />)

    await user.type(legenda(), "https://exemplo.pt/um/caminho/longo")
    expect(enderecos()).toHaveLength(1)

    await screen.findByDisplayValue("Fim", {}, { timeout: 3000 })
    expect(hostPreview).toHaveBeenCalledExactlyOnceWith("https://exemplo.pt/um/caminho/longo")
  })

  it("Publish before the card arrives sends the cold card with the link", async () => {
    hostPreview.mockReturnValue(new Promise(() => {}))
    const user = userEvent.setup()
    render(<Harness />)

    await user.type(legenda(), "https://exemplo.pt/ja")
    await user.click(screen.getByRole("button", { name: strings.social.publish }))

    expect(post).toHaveBeenCalledTimes(1)
    expect(post.mock.calls[0]?.[2]).toEqual(expect.objectContaining({ links: [{ url: "https://exemplo.pt/ja", kind: "link" }] }))
  })

  it("a YouTube address is a video card", async () => {
    hostPreview.mockReturnValue(new Promise(() => {}))
    const user = userEvent.setup()
    render(<Harness />)

    await user.type(legenda(), "https://www.youtube.com/watch?v=dQw4w9WgXcQ")

    await waitFor(() => expect(ultimoRascunho?.links).toEqual([{ url: "https://www.youtube.com/watch?v=dQw4w9WgXcQ", kind: "video" }]))
  })

  it("the x takes the card off, and it does not come back while the address stays", async () => {
    hostPreview.mockResolvedValue({ title: "Fora" })
    const user = userEvent.setup()
    render(<Harness />)

    await user.type(legenda(), "https://exemplo.pt/fora")
    expect(enderecos()).toHaveLength(1)
    await user.click(screen.getByRole("button", { name: "×" }))
    expect(enderecos()).toHaveLength(0)

    await user.type(legenda(), " e mais texto")
    expect(enderecos()).toHaveLength(0)
    await user.click(screen.getByRole("button", { name: strings.social.publish }))
    expect(post.mock.calls[0]?.[2]).toEqual(expect.objectContaining({ links: [] }))
  })

  it("taking the address out of the caption takes its card off", async () => {
    hostPreview.mockReturnValue(new Promise(() => {}))
    const user = userEvent.setup()
    render(<Harness rascunho={{ caption: "", images: [], links: [] }} />)

    await user.type(legenda(), "https://exemplo.pt/x")
    expect(enderecos()).toHaveLength(1)
    await user.clear(legenda())
    await waitFor(() => expect(enderecos()).toHaveLength(0))
  })

  it("a card added by hand with the same address is not doubled", async () => {
    hostPreview.mockReturnValue(new Promise(() => {}))
    const user = userEvent.setup()
    render(<Harness rascunho={{ caption: "", images: [], links: [{ url: "https://exemplo.pt/mao", kind: "link" }] }} />)

    await user.type(legenda(), "https://exemplo.pt/mao")
    expect(enderecos().map((campo) => campo.value)).toEqual(["https://exemplo.pt/mao"])
  })
})
