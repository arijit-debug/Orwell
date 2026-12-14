import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, render, waitFor } from "@testing-library/react"
import { BridgeContext } from "../../App.js"
import type { EnclaveBridge, EventoDeMedia } from "../../bridge.js"
import type { ChatMessage, MediaItem } from "../../types.js"
import { strings } from "../../strings.js"
import { PublicacoesDoPerfil } from "./ProfileBody.js"

/**
 * Seen in 1.4.12: on a profile's Posts tab some tiles showed no
 * thumbnail, only a dark card with the post caption, while the feed drew the
 * same post. A media tile shows its thumbnail, or a clear "loading" or
 * "stored on another device" state: never the caption alone.
 */

afterEach(cleanup)

let n = 0
const novoSha = (): string => `capa-${++n}-${Math.random().toString(36).slice(2)}`
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47])

function ponte(bytes: (sha: string) => Promise<Uint8Array | null>) {
  const ouvintes = new Set<(evento: EventoDeMedia) => void>()
  const media = {
    bytes: vi.fn(bytes),
    fixar: vi.fn(async () => {}),
    soltar: vi.fn(async () => {}),
    estado: vi.fn(),
    definirTecto: vi.fn(),
    trazer: vi.fn(async () => ({ ok: true as const })),
  }
  const bridge = {
    media,
    on: {
      media: (handler: (evento: EventoDeMedia) => void) => {
        ouvintes.add(handler)
        return () => ouvintes.delete(handler)
      },
    },
  } as unknown as EnclaveBridge
  return { bridge, media }
}

const post = (id: string, media: MediaItem[], caption = "Orwell Arca 1.0"): ChatMessage => ({
  channel: "!m:s",
  seq: 1,
  sender: "@ana:s",
  payload: { t: "post", id, caption, media, postedAt: Date.now() - 3_600_000 },
})

function montar(posts: ChatMessage[], bridge: EnclaveBridge): void {
  render(
    <BridgeContext.Provider value={bridge}>
      <PublicacoesDoPerfil posts={posts} onOpenPost={() => {}} rotulo="Posts" />
    </BridgeContext.Provider>,
  )
}

const semLegenda = (): void => expect(document.querySelector(".post-tile-sem-imagem")).toBeNull()

describe("Profile tiles: a media post never falls back to its caption", () => {
  it("a video from the vault draws its poster by reference (poster as { ref })", async () => {
    const sha = novoSha()
    const { bridge, media } = ponte(async (pedido) => (pedido === sha ? PNG : null))
    const video = {
      name: "v.mp4",
      mediaType: "video/mp4",
      poster: { ref: sha },
      duration: 12,
      partes: { n: 1, sha256: "a".repeat(64), bytes: 9 },
      w: 1080,
      h: 1920,
    } as unknown as MediaItem
    montar([post("v", [video])], bridge)
    await waitFor(() => expect(document.querySelector(".post-tile > img")).toBeTruthy())
    expect(media.bytes).toHaveBeenCalledWith(sha)
    semLegenda()
  })

  it("an evicted marker draws the sender's thumbnail it carries (miniInline as text)", () => {
    const { bridge } = ponte(async () => null)
    const marcador: MediaItem = { evicted: true, name: "arca.png", mediaType: "image/png", w: 1600, h: 900, miniInline: "data:image/png;base64,iVBORw0KGgo=" }
    montar([post("e", [marcador])], bridge)
    expect(document.querySelector(".post-tile > img")?.getAttribute("src")).toBe("data:image/png;base64,iVBORw0KGgo=")
    semLegenda()
  })

  it("an evicted marker draws the thumbnail the vault stored (miniInline as { ref })", async () => {
    const sha = novoSha()
    const { bridge } = ponte(async (pedido) => (pedido === sha ? PNG : null))
    const marcador: MediaItem = { evicted: true, name: "arca.png", mediaType: "image/png", miniInline: { ref: sha } }
    montar([post("e", [marcador])], bridge)
    await waitFor(() => expect(document.querySelector(".post-tile > img")).toBeTruthy())
    semLegenda()
  })

  it("while the thumbnail is on its way, the tile says it is loading", () => {
    const { bridge } = ponte(() => new Promise<Uint8Array | null>(() => {}))
    const foto: MediaItem = { ref: novoSha(), mediaType: "image/png", w: 800, h: 600 }
    montar([post("f", [foto])], bridge)
    const ladrilho = document.querySelector(".post-tile") as HTMLElement
    expect(ladrilho.querySelector(".post-tile-a-carregar")).toBeTruthy()
    expect(ladrilho.getAttribute("aria-busy")).toBe("true")
    semLegenda()
  })

  it("a thumbnail this device does not have says so, not the caption", async () => {
    const { bridge } = ponte(async () => null)
    const foto: MediaItem = { ref: novoSha(), mediaType: "image/png", w: 800, h: 600 }
    montar([post("f", [foto]), post("e", [{ evicted: true, name: "praia.png" }])], bridge)
    await waitFor(() => expect(document.querySelectorAll(".post-tile-noutro-aparelho").length).toBe(2))
    for (const aviso of document.querySelectorAll(".post-tile-noutro-aparelho")) expect(aviso.textContent).toBe(strings.media.noutroAparelho)
    semLegenda()
  })

  it("a video with no poster at all keeps a video tile with its duration, not the caption", () => {
    const { bridge } = ponte(async () => null)
    const video = { name: "v.mp4", mediaType: "video/mp4", duration: 72, partes: { n: 1, sha256: "b".repeat(64), bytes: 9 } } as MediaItem
    montar([post("v", [video])], bridge)
    expect(document.querySelector(".post-tile .post-tile-sem-miniatura")).toBeTruthy()
    expect(document.querySelector(".post-tile-video")?.textContent).toContain("1:12")
    semLegenda()
  })
})
