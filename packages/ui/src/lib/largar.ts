import { imagemPelosBytes } from "./colar.js"

/**
 * Files dropped on a conversation (P4.2, 1.4.16).
 *
 * The same reading as paste (`lib/colar.ts`): the declared type picks nothing,
 * the first bytes decide what is an image. What is not an image goes as a
 * file, the way the file button takes it. Dropping attaches; it never sends.
 */

/** A drag that carries files. Text or a link dragged from a page does not open the zone. */
export function arrastoComFicheiros(dados: DataTransfer | null | undefined): boolean {
  return Array.from(dados?.types ?? []).includes("Files")
}

/**
 * A folder among the dropped items: the whole drop is refused (Error 526).
 *
 * `webkitGetAsEntry` says it where it exists (all three engines today). Where
 * it does not, a folder comes as a `File` with no bytes and no type.
 */
export function pastaNoArrasto(dados: DataTransfer): boolean {
  const itens = dados.items
  let viuEntradas = false
  for (let i = 0; i < (itens?.length ?? 0); i++) {
    const item = itens[i] as (DataTransferItem & { webkitGetAsEntry?: () => { isDirectory: boolean } | null }) | undefined
    if (!item || item.kind !== "file" || typeof item.webkitGetAsEntry !== "function") continue
    viuEntradas = true
    if (item.webkitGetAsEntry()?.isDirectory) return true
  }
  if (viuEntradas) return false
  return Array.from(dados.files ?? []).some((ficheiro) => ficheiro.size === 0 && ficheiro.type === "")
}

/** Images (confirmed by their bytes, with the true type) apart from the other files, in drop order. */
export async function separarLargados(largados: readonly File[]): Promise<{ imagens: File[]; ficheiros: File[] }> {
  const lidos = await Promise.all(largados.map(async (ficheiro) => ({ ficheiro, imagem: await imagemPelosBytes(ficheiro).catch(() => null) })))
  const imagens: File[] = []
  const ficheiros: File[] = []
  for (const { ficheiro, imagem } of lidos) {
    if (imagem) imagens.push(imagem)
    else ficheiros.push(ficheiro)
  }
  return { imagens, ficheiros }
}
