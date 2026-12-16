import { describe, expect, it } from "vitest"
import { arrastoComFicheiros, pastaNoArrasto, separarLargados } from "./largar.js"

/** A drag-and-drop in files (P4.2, 1.4.16): bytes decide what is an image, a folder refuses all. */

const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0x0d, 0x49, 0x48, 0x44, 0x52])
const PDF = new TextEncoder().encode("%PDF-1.7\n%âãÏÓ\n1 0 obj")

/** The shape of a `DataTransfer` this file reads: `types`, `files` and `items`. */
function arrasto(ficheiros: File[], opcoes: { tipos?: string[]; pastas?: boolean[]; semEntrada?: boolean } = {}): DataTransfer {
  const items = ficheiros.map((ficheiro, i) => ({
    kind: "file",
    type: ficheiro.type,
    getAsFile: () => ficheiro,
    ...(opcoes.semEntrada ? {} : { webkitGetAsEntry: () => ({ isDirectory: opcoes.pastas?.[i] ?? false }) }),
  }))
  return { types: opcoes.tipos ?? ["Files"], files: ficheiros, items } as unknown as DataTransfer
}

describe("largar", () => {
  it("splits images from other files by their first bytes", async () => {
    const foto = new File([PNG], "foto.png", { type: "image/png" })
    const semTipo = new File([PNG], "captura", { type: "" })
    const relatorio = new File([PDF], "relatorio.pdf", { type: "application/pdf" })
    const { imagens, ficheiros } = await separarLargados([foto, relatorio, semTipo])
    expect(imagens.map((f) => f.name)).toEqual(["foto.png", "captura"])
    expect(imagens.map((f) => f.type)).toEqual(["image/png", "image/png"])
    expect(ficheiros.map((f) => f.name)).toEqual(["relatorio.pdf"])
  })

  it("a declared image type with other bytes is a file, not an image", async () => {
    const falsa = new File([PDF], "nao-e.png", { type: "image/png" })
    const { imagens, ficheiros } = await separarLargados([falsa])
    expect(imagens).toEqual([])
    expect(ficheiros.map((f) => f.name)).toEqual(["nao-e.png"])
  })

  it("a folder refuses the whole drop", () => {
    const foto = new File([PNG], "foto.png", { type: "image/png" })
    const pasta = new File([], "fotos", { type: "" })
    expect(pastaNoArrasto(arrasto([foto, pasta], { pastas: [false, true] }))).toBe(true)
    expect(pastaNoArrasto(arrasto([foto], { pastas: [false] }))).toBe(false)
    // Without `webkitGetAsEntry`: an empty file with no type is a folder.
    expect(pastaNoArrasto(arrasto([foto, pasta], { semEntrada: true }))).toBe(true)
    expect(pastaNoArrasto(arrasto([foto], { semEntrada: true }))).toBe(false)
  })

  it("only a drag that carries files counts", () => {
    expect(arrastoComFicheiros(arrasto([], { tipos: ["Files"] }))).toBe(true)
    expect(arrastoComFicheiros(arrasto([], { tipos: ["text/plain", "text/uri-list"] }))).toBe(false)
    expect(arrastoComFicheiros(null)).toBe(false)
  })
})
