import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import type { EnclaveBridge } from "../../bridge.js"
import { BridgeContext } from "../../App.js"
import { ToastProvider } from "../../components/Toast.js"
import { ConfirmarProvider } from "../../hooks/useConfirmar.js"
import { strings } from "../../strings.js"
import { chaveDaVista } from "../../lib/vistaDoFeed.js"
import { IMAGE_BUDGETS } from "../../lib/images.js"
import { PUBLIC_POST_PAYLOAD_MAX_BYTES } from "@enclave/client-core"

/*
  Photos in a community feed room (open item of slice J). The compressor is the
  device's own (canvas, WebCodecs): a stand-in here, so the test reads what the
  room composer does with it. Its own tests are in `lib/compressao/`.
*/
const preparadas: { original?: boolean }[] = []
const orcamentos: { maxBytes: number; maxBytesAnimado?: number }[] = []
/** What the stand-in compressor hands back: by default a tiny WebP; a test can make it the budget's full size. */
let saida: ((orcamento: { maxBytes: number }) => string) | null = null
vi.mock("../../lib/compressao/index.js", () => ({
  prepararImagem: async (_ficheiro: Blob, orcamento: { maxBytes: number }, opcoes: { original?: boolean } = {}) => {
    preparadas.push(opcoes)
    orcamentos.push(orcamento)
    const dataUrl = saida ? saida(orcamento) : "data:image/webp;base64,UklGRg=="
    return { dataUrl, bytes: Math.floor(((dataUrl.length - dataUrl.indexOf(",") - 1) * 3) / 4), width: 4, height: 3 }
  },
}))
const { SalaDeFeed } = await import("./SalaDeFeed.js")

afterEach(cleanup)
beforeEach(() => {
  preparadas.length = 0
  orcamentos.length = 0
  saida = null
  localStorage.setItem(chaveDaVista("@me:s"), "lista")
})

const postNaSala = vi.fn().mockResolvedValue("novo")
const bridge = {
  social: { react: vi.fn(), comment: vi.fn(), removeComment: vi.fn() },
  channels: { postNaSala, accaoNaSalaDeFeed: vi.fn() },
} as unknown as EnclaveBridge

function montar(publica = false): void {
  render(
    <BridgeContext.Provider value={bridge}>
      <ToastProvider>
        <ConfirmarProvider>
          <SalaDeFeed channel="!c:s" room="mural" nome="Mural" messages={[]} me="@me:s" nameFor={(s) => s} directory={new Map()} pode={() => false} podePublicar publica={publica} />
        </ConfirmarProvider>
      </ToastProvider>
    </BridgeContext.Provider>,
  )
}

async function escolher(): Promise<void> {
  const campo = screen.getByLabelText(strings.social.attachImage) as HTMLInputElement
  await act(async () => {
    fireEvent.change(campo, { target: { files: [new File([new Uint8Array([1, 2, 3])], "praia.jpg", { type: "image/jpeg" })] } })
  })
}

describe("SalaDeFeed: photos in a feed room", () => {
  it("a chosen photo goes through the compressor, shows in the draft, and goes out with the post", async () => {
    postNaSala.mockClear()
    montar()
    await escolher()
    expect(preparadas).toHaveLength(1)
    expect(document.querySelector(".draft-image img")?.getAttribute("src")).toBe("data:image/webp;base64,UklGRg==")
    // A photo alone is a post: no text needed.
    fireEvent.click(screen.getByRole("button", { name: strings.social.publish }))
    await waitFor(() => expect(postNaSala).toHaveBeenCalled())
    const [canal, sala, , , extras] = postNaSala.mock.calls[0] as [string, string, string, string[], { media?: unknown[] }]
    expect([canal, sala]).toEqual(["!c:s", "mural"])
    expect(extras.media).toEqual([{ inline: "data:image/webp;base64,UklGRg==", name: "imagem-1", mediaType: "image/webp" }])
    // Sent: the draft is empty again.
    await waitFor(() => expect(document.querySelector(".draft-image")).toBeNull())
  })

  it("a photo can be taken out of the draft", async () => {
    montar()
    await escolher()
    fireEvent.click(screen.getByRole("button", { name: strings.common.remove }))
    expect(document.querySelector(".draft-image")).toBeNull()
  })
})

/** A WebP data URL of exactly `bytes` image bytes. */
const webp = (bytes: number): string => `data:image/webp;base64,${"A".repeat(Math.ceil(bytes / 3) * 4)}`

describe("SalaDeFeed: photos in a feed room of the official community (1.4.13)", () => {
  it("compresses each photo to what a signed public post holds, not to the MLS budget, and the post goes out", async () => {
    postNaSala.mockClear()
    saida = (orcamento) => webp(orcamento.maxBytes)
    montar(true)
    await escolher()
    expect(orcamentos).toHaveLength(1)
    expect(orcamentos[0]!.maxBytes).toBeLessThanOrEqual(PUBLIC_POST_PAYLOAD_MAX_BYTES)
    expect(orcamentos[0]!.maxBytes).toBeGreaterThan(64 * 1024)
    expect(orcamentos[0]!.maxBytesAnimado ?? 0).toBeLessThanOrEqual(orcamentos[0]!.maxBytes)
    expect(document.querySelector(".draft-image")).not.toBeNull()
    fireEvent.click(screen.getByRole("button", { name: strings.social.publish }))
    await waitFor(() => expect(postNaSala).toHaveBeenCalled())
  })

  it("a second photo gets only what the first left", async () => {
    saida = (orcamento) => webp(Math.min(orcamento.maxBytes, 40_000))
    montar(true)
    await escolher()
    await escolher()
    expect(orcamentos).toHaveLength(2)
    expect(orcamentos[1]!.maxBytes).toBeLessThanOrEqual(orcamentos[0]!.maxBytes - 40_000)
    expect(document.querySelectorAll(".draft-image")).toHaveLength(2)
  })

  it("when the first photo filled the post, the next is refused in the draft, not by the server", async () => {
    saida = (orcamento) => webp(orcamento.maxBytes)
    montar(true)
    await escolher()
    await escolher()
    expect(document.querySelectorAll(".draft-image")).toHaveLength(1)
    expect(await screen.findByText(strings.social.imagesNoRoom)).toBeTruthy()
  })

  it("a private community's feed room keeps the MLS budget", async () => {
    montar(false)
    await escolher()
    expect(orcamentos[0]!.maxBytes).toBe(IMAGE_BUDGETS.post.maxBytes)
  })
})
