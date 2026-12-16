/**
 * What the screen reader says about new messages (1.4.16, P16.1).
 *
 * The message list is a quiet `log`: it is a window of lines that slides, and
 * a live list would make the reader say old lines again each time the window
 * moves. New messages are said from a separate live region, one line each,
 * with a limit: a busy room must not talk over everything else.
 *
 * Pure functions and a small limiter with an injected clock, away from the
 * screen, so each rule has a test that does not mount the app.
 */

import { strings } from "../strings.js"
import type { ChatMessage } from "../types.js"
import { eImagem } from "./ficheiros.js"
import { analisarFormatacao, type Pedaco } from "./formatacao.js"
import { MENTION_ADDRESS } from "./mentions.js"
import { votacaoDe } from "./votacoes.js"

/** The longest summary the reader says, in characters. */
export const RESUMO_MAX = 120
/** Lines said per room in one window. Above it, one count line. */
export const POR_JANELA = 6
/** The window of the limit: one minute. */
export const JANELA_MS = 60_000

function textoDe(pedacos: readonly Pedaco[]): string {
  return pedacos
    .map((pedaco) => {
      if (pedaco.tipo === "texto" || pedaco.tipo === "codigo") return pedaco.texto
      // Hidden text is never read: the reader says that something is hidden.
      if (pedaco.tipo === "spoiler") return strings.leitorDeEcra.spoiler
      return textoDe(pedaco.filhos)
    })
    .join("")
}

/**
 * What the reader says about a message, after the name.
 *
 * The text without formatting marks, with each mention as the person's name,
 * cut at `RESUMO_MAX`. A poll says the word for poll. With no text, an image
 * or a file says its word. Nothing to say gives `null`.
 */
export function resumoParaLeitor(payload: ChatMessage["payload"], nameFor: (endereco: string) => string): string | null {
  if (votacaoDe(payload)) return strings.leitorDeEcra.votacao
  const corpo = payload.body ?? ""
  if (corpo.trim() !== "") {
    const plano = textoDe(analisarFormatacao(corpo))
      .replace(MENTION_ADDRESS, (mencao) => nameFor(mencao))
      .replace(/\s+/g, " ")
      .trim()
    if (plano.length <= RESUMO_MAX) return plano
    return `${plano.slice(0, RESUMO_MAX - 1).trimEnd()}…`
  }
  const anexos = payload.attachments ?? []
  if (anexos.length === 0) return null
  return anexos.some(eImagem) ? strings.leitorDeEcra.imagem : strings.leitorDeEcra.ficheiro
}

/** The clock of the limit. Injected in the tests; the real one is `Date.now` and `setTimeout`. */
export interface Relogio {
  agora(): number
  agendar(fn: () => void, ms: number): unknown
  cancelar(id: unknown): void
}

const RELOGIO_REAL: Relogio = {
  agora: () => Date.now(),
  agendar: (fn, ms) => setTimeout(fn, ms),
  cancelar: (id) => clearTimeout(id as ReturnType<typeof setTimeout>),
}

export interface TectoDeAnuncios {
  /** A line for a new message: said now, or counted for the end of the window. */
  receber(linha: string): void
  /** The room changed: forget the window and its count. */
  limpar(): void
}

/**
 * At most `POR_JANELA` lines per minute, for one room.
 *
 * The window opens with the first line. Lines above the limit are counted, and
 * when the window ends the reader says one line with the count. The next line
 * after that opens a new window. The owner calls `limpar` on a room change.
 */
export function criarTectoDeAnuncios(dizer: (linha: string) => void, relogio: Relogio = RELOGIO_REAL): TectoDeAnuncios {
  let ditas = 0
  let contadas = 0
  let fim: unknown = null

  const fecharJanela = (): void => {
    fim = null
    const n = contadas
    ditas = 0
    contadas = 0
    if (n > 0) dizer(strings.leitorDeEcra.muitas(n))
  }

  return {
    receber(linha) {
      if (fim === null) fim = relogio.agendar(fecharJanela, JANELA_MS)
      if (ditas < POR_JANELA) {
        ditas++
        dizer(linha)
      } else {
        contadas++
      }
    },
    limpar() {
      if (fim !== null) relogio.cancelar(fim)
      fim = null
      ditas = 0
      contadas = 0
    },
  }
}
