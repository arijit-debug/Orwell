import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, screen, waitFor } from "@testing-library/react"
import { strings } from "../../strings.js"
import { abrirConversa, LAGAR } from "../../testes/conversaDeTeste.js"

/**
 * Files dropped on the conversation (P4.2, 1.4.16): the zone over the
 * conversation, and the files in the composer, by the same path as the
 * buttons. Dropping attaches; Enter sends.
 */

vi.mock("../../lib/compressao/index.js", async (original) => ({
  ...(await original<typeof import("../../lib/compressao/index.js")>()),
  prepararImagem: async () => ({ dataUrl: "data:image/png;base64,iVBORw0KGgo=", bytes: 8, width: 1, height: 1 }),
}))

afterEach(cleanup)
beforeEach(() => localStorage.clear())

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52])
const PDF = new TextEncoder().encode("%PDF-1.7\n1 0 obj")

function arrasto(ficheiros: File[], pastas: boolean[] = []): DataTransfer {
  return {
    types: ["Files"],
    files: ficheiros,
    items: ficheiros.map((ficheiro, i) => ({
      kind: "file",
      type: ficheiro.type,
      getAsFile: () => ficheiro,
      webkitGetAsEntry: () => ({ isDirectory: pastas[i] ?? false }),
    })),
    dropEffect: "none",
  } as unknown as DataTransfer
}

const area = (): HTMLElement => document.querySelector<HTMLElement>("main.main")!

function largar(ficheiros: File[], pastas: boolean[] = []): void {
  const dados = arrasto(ficheiros, pastas)
  fireEvent.dragEnter(area(), { dataTransfer: dados })
  expect(document.querySelector(".zona-de-largar")?.textContent).toContain(strings.largar.zona)
  fireEvent.dragOver(area(), { dataTransfer: dados })
  fireEvent.drop(area(), { dataTransfer: dados })
}

describe("ChatScreen: drop files on the conversation", { timeout: 60_000 }, () => {
  it("a dropped PNG shows in the composer preview and is not sent", async () => {
    const send = vi.fn(async () => ({ ok: true }))
    await abrirConversa({ send })
    largar([new File([PNG], "foto.png", { type: "image/png" })])
    await waitFor(() => expect(document.querySelectorAll(".composer-images li").length).toBe(1))
    expect(document.querySelector(".zona-de-largar")).toBeNull()
    expect(send).not.toHaveBeenCalled()
  })

  it("a dropped PDF shows as a file", async () => {
    await abrirConversa()
    largar([new File([PDF], "relatorio.pdf", { type: "application/pdf" })])
    await waitFor(() => expect(document.querySelector(".composer-files")?.textContent).toContain("relatorio.pdf"))
    expect(document.querySelector(".composer-images")).toBeNull()
  })

  it("a dropped folder shows Error 526", async () => {
    await abrirConversa()
    largar([new File([PNG], "foto.png", { type: "image/png" }), new File([], "fotos", { type: "" })], [false, true])
    await waitFor(() => expect(document.querySelector(".chat-composer .field-note.warn")?.textContent).toContain("526"))
    expect(document.querySelector(".composer-images, .composer-files")).toBeNull()
  })

  it("a read-only room has no zone", async () => {
    await abrirConversa({ permissoes: { em: () => [] } })
    await screen.findByText(strings.soLeitura.semEscrita)
    const zona = area() ?? document.querySelector(".main")!
    fireEvent.dragEnter(zona, { dataTransfer: arrasto([new File([PDF], "a.pdf", { type: "application/pdf" })]) })
    expect(document.querySelector(".zona-de-largar")).toBeNull()
  })

  it("a first-day account in the official community gets the same notice as the button (F21: on the try, with the time left)", async () => {
    const agora = Date.now()
    await abrirConversa({
      comum: LAGAR,
      contaNova: { ate24h: agora + 90 * 60_000, ate72h: agora + 7_200_000, intervaloAte24hS: 30, intervaloAte72hS: 10 },
    })
    largar([new File([PDF], "relatorio.pdf", { type: "application/pdf" })])
    await waitFor(() =>
      expect(document.querySelector(".chat-composer .aviso-de-limite")?.textContent).toContain(
        "Poderás partilhar imagens, ficheiros e GIFs nesta comunidade dentro de 2 h.",
      ),
    )
    expect(document.querySelector(".composer-files")).toBeNull()
  })
})
