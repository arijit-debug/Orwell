import { useEffect, useRef, useState } from "react"
import type { ChatMessage } from "../types.js"
import { criarTectoDeAnuncios, resumoParaLeitor, type TectoDeAnuncios } from "../lib/anunciosDoLeitor.js"
import { strings } from "../strings.js"
import { chaveDe } from "../hooks/usePorLer.js"

/** Lines kept in the region. Only the new ones are said; old ones are trimmed so the region does not grow. */
const LINHAS_GUARDADAS = 20

/**
 * The live region that says new messages to the screen reader (1.4.16, P16.1).
 *
 * A new message: it arrived live, from someone else, in the open room, after
 * the last line this region already knew. Not new: our own, older lines
 * loaded above ("Load older", also those that came live earlier in the visit),
 * what comes in while catching up (no `aoVivo`), messages of blocked people
 * and edits (same id). See `lib/anunciosDoLeitor.ts` for the words and the
 * limit of six a minute.
 *
 * The region is apart from the list, `sr-only`, and empties on a room change.
 */
export function AnunciosDeMensagens({
  conversa,
  messages,
  me,
  nameFor,
  ocultar,
}: {
  /** The open conversation (channel and room). A change empties the region. */
  conversa: string
  messages: readonly ChatMessage[]
  me: string | null
  nameFor: (sender: string) => string
  ocultar?: ((message: ChatMessage) => boolean) | undefined
}): React.JSX.Element {
  const [linhas, setLinhas] = useState<readonly { id: number; texto: string }[]>([])
  const proxima = useRef(0)
  const tecto = useRef<TectoDeAnuncios | null>(null)
  if (tecto.current === null) {
    tecto.current = criarTectoDeAnuncios((texto) => {
      const id = proxima.current++
      setLinhas((antes) => [...antes.slice(-(LINHAS_GUARDADAS - 1)), { id, texto }])
    })
  }
  useEffect(() => () => tecto.current?.limpar(), [])

  // Read in the effect, not dependencies: their identity changes on renders that bring nothing new.
  const leitura = useRef({ me, nameFor, ocultar })
  leitura.current = { me, nameFor, ocultar }

  const conversaVista = useRef<string | null>(null)
  const vistas = useRef(new Set<string>())

  useEffect(() => {
    const limite = tecto.current!
    if (conversaVista.current !== conversa) {
      conversaVista.current = conversa
      limite.limpar()
      setLinhas([])
      vistas.current = new Set(messages.map(chaveDe))
      return
    }
    // Only what comes after the newest line already known: what loads above is history.
    let depois = -1
    for (let i = messages.length - 1; i >= 0; i--) {
      if (vistas.current.has(chaveDe(messages[i]!))) {
        depois = i
        break
      }
    }
    const { me: eu, nameFor: nome, ocultar: oculta } = leitura.current
    for (let i = depois + 1; i < messages.length; i++) {
      const message = messages[i]!
      if (message.aoVivo !== true || message.payload.t !== "message") continue
      if (eu !== null && message.sender === eu) continue
      if (oculta?.(message)) continue
      const resumo = resumoParaLeitor(message.payload, nome)
      if (resumo !== null) limite.receber(strings.leitorDeEcra.linha(nome(message.sender), resumo))
    }
    for (const message of messages) vistas.current.add(chaveDe(message))
  }, [conversa, messages])

  return (
    <div className="sr-only" role="log" aria-live="polite" aria-relevant="additions">
      {linhas.map((linha) => (
        <p key={linha.id}>{linha.texto}</p>
      ))}
    </div>
  )
}
