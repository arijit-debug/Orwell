import { useEffect, useRef, useState, type DragEvent } from "react"
import { arrastoComFicheiros } from "../lib/largar.js"

/**
 * The drop zone over a conversation (P4.2, 1.4.16).
 *
 * The zone shows while files are dragged over the element that spreads
 * `propriedades`, and only then: text or a link dragged from a page keeps the
 * browser's own behaviour. A counter of `dragenter` and `dragleave` keeps it
 * still while the pointer crosses the children of the area.
 *
 * The whole document refuses a file drop it does not take: without that, a
 * file dropped beside the zone replaces the app with the file.
 *
 * A dialog open over the app keeps it hidden too.
 *
 * Esc, a drag that leaves the window (the counter falls to zero) and a drop
 * close it. `ativa` false (a
 * read-only room, a dialog open) never shows it, and a drop there attaches
 * nothing.
 */
/** A dialog is open over the app: a drop must not attach behind it. */
const dialogoAberto = (): boolean => document.querySelector('[aria-modal="true"]') !== null

export function useZonaDeLargar({ ativa, onLargar }: { ativa: boolean; onLargar: (dados: DataTransfer) => void }): {
  visivel: boolean
  propriedades: {
    onDragEnter: (event: DragEvent) => void
    onDragOver: (event: DragEvent) => void
    onDragLeave: (event: DragEvent) => void
    onDrop: (event: DragEvent) => void
  }
} {
  const [visivel, setVisivel] = useState(false)
  const entradas = useRef(0)
  const fechar = (): void => {
    entradas.current = 0
    setVisivel(false)
  }

  useEffect(() => {
    if (!ativa) fechar()
  }, [ativa])

  useEffect(() => {
    const recusar = (event: globalThis.DragEvent): void => {
      if (arrastoComFicheiros(event.dataTransfer)) event.preventDefault()
    }
    const largadoFora = (event: globalThis.DragEvent): void => {
      recusar(event)
      fechar()
    }
    const tecla = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && entradas.current > 0) fechar()
    }
    document.addEventListener("dragover", recusar)
    document.addEventListener("drop", largadoFora)
    document.addEventListener("dragend", fechar)
    document.addEventListener("keydown", tecla)
    return () => {
      document.removeEventListener("dragover", recusar)
      document.removeEventListener("drop", largadoFora)
      document.removeEventListener("dragend", fechar)
      document.removeEventListener("keydown", tecla)
    }
  }, [])

  return {
    visivel,
    propriedades: {
      onDragEnter: (event) => {
        if (!ativa || dialogoAberto() || !arrastoComFicheiros(event.dataTransfer)) return
        event.preventDefault()
        entradas.current++
        setVisivel(true)
      },
      onDragOver: (event) => {
        if (!arrastoComFicheiros(event.dataTransfer)) return
        event.preventDefault()
        if (event.dataTransfer) event.dataTransfer.dropEffect = ativa ? "copy" : "none"
      },
      onDragLeave: () => {
        if (entradas.current === 0) return
        entradas.current--
        if (entradas.current === 0) setVisivel(false)
      },
      onDrop: (event) => {
        if (!arrastoComFicheiros(event.dataTransfer)) return
        event.preventDefault()
        const tinhaZona = entradas.current > 0
        fechar()
        if (ativa && tinhaZona) onLargar(event.dataTransfer)
      },
    },
  }
}
