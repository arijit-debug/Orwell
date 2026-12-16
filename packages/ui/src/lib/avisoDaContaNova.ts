import { strings, translateError } from "../strings.js"
import { codigoDoErro } from "./codigosDeErro.js"

/**
 * A new account's limits, said only when an action is refused (1.4.16, F21).
 *
 * The founder's rule: "Nunca aparece a quem não bateu no limite." Nothing here is
 * shown before the person tries; the screens call this from the refusal itself.
 * The text is the approved one (the error catalogs hold it, with the time left in
 * the detail), the code goes in the `title` and the log, never in the text.
 */

const MINUTO_MS = 60_000
const HORA_MS = 60 * MINUTO_MS
const DIA_MS = 24 * HORA_MS

/** The keys of the notices, in code order (920 to 927; 923 is for 1.4.17). */
export const AVISOS_DA_CONTA_NOVA = [
  "a new account sends one message every few seconds here",
  "a new account shares images, files and gifs here later",
  "a new account sends links as text here for now",
  "a new account creates communities later",
  "a new account creates rooms later",
  "a new account votes in polls later",
  "a new account starts a private conversation with a friend request",
] as const

export type ChaveDoAviso = (typeof AVISOS_DA_CONTA_NOVA)[number]

/** "18 h", "2 dias", "12 min": the time left, always rounded up and never zero. */
export function tempoQueFalta(ms: number): string {
  const t = strings.limitesDaConta
  if (ms < HORA_MS) return t.minutos(Math.max(1, Math.ceil(ms / MINUTO_MS)))
  if (ms < DIA_MS) return t.horas(Math.ceil(ms / HORA_MS))
  return t.dias(Math.ceil(ms / DIA_MS))
}

export interface AvisoDaContaNova {
  texto: string
  /** "Error 921": for the `title`, and the code is written to the log of shown errors. */
  titulo: string
}

export function avisoDaContaNova(chave: ChaveDoAviso, detalhe: { tempo?: string; segundos?: number } = {}): AvisoDaContaNova {
  const completo = translateError(chave, detalhe)
  const quebra = completo.indexOf("\n")
  return { texto: quebra === -1 ? completo : completo.slice(quebra + 1), titulo: strings.errors.codigo(codigoDoErro(chave)) }
}

/**
 * "Criar comunidade" of a new account at its cap (F21, context 5a): the refusal, or
 * `null` when the creation goes on. The cap of a new account lasts its first 72
 * hours, so the time left is exact. Without the window, or past it, the server
 * decides as before.
 */
export function recusaDaNovaComunidade(
  quota: { criados: number; maximo: number; contaNova: boolean } | null,
  conta: { ate72h: number } | null,
  agora: number,
): AvisoDaContaNova | null {
  if (!quota?.contaNova || quota.criados < quota.maximo || !conta || conta.ate72h <= agora) return null
  return avisoDaContaNova("a new account creates communities later", { tempo: tempoQueFalta(conta.ate72h - agora) })
}
