import type { AppNotification } from "./notifications.js"

/**
 * Notifications read on open (1.4.14).
 *
 * A conversation or room is read when its read mark moves: opened here (`useUnreads`,
 * `useLerSalaAberta`), or the mark arrives from another device of the account (`estado.lidas`,
 * already synced end to end; no protocol change). Every notification for the messages up to
 * that mark then counts as read:
 *
 * - the bell: `mention` and `dm-message` entries of that conversation (and room) up to the mark;
 * - the system notices this page or host still shows for it: the desktop host closes them by
 *   id (and takes them off its badge count), the page closes its own `Notification`, and the
 *   Service Worker's are found by their random tag and closed.
 *
 * One rule for both, `marca(canal, sala)`: the time up to which that conversation or room is
 * read, the same mark the unread counts use (`marcaDaSala`), so a badge and a notification never
 * disagree on what is read.
 */

/** Up to when a conversation (no `sala`) or a room of a community was read, in ms. */
export type MarcaDeLeitura = (canal: string, sala: string | undefined) => number

/** The kinds that are about messages: the ones a read conversation makes read. */
const DE_MENSAGENS: ReadonlySet<AppNotification["kind"]> = new Set(["mention", "dm-message"])

/** The bell with the entries of read conversations read. The same list when nothing changes. */
export function marcarLidasPelasConversas(lista: AppNotification[], marca: MarcaDeLeitura): AppNotification[] {
  const lida = (entrada: AppNotification): boolean =>
    !entrada.read && DE_MENSAGENS.has(entrada.kind) && entrada.channel !== undefined && entrada.at <= marca(entrada.channel, entrada.room)
  if (!lista.some(lida)) return lista
  return lista.map((entrada) => (lida(entrada) ? { ...entrada, read: true } : entrada))
}

/** A system notice still shown, with how to close it: by the host (in batches, by id), or by itself. */
interface Mostrado {
  id: string
  canal: string
  sala: string | undefined
  at: number
  fecharNoAnfitriao?: (ids: string[]) => void
  fechar?: () => void
}

/** Bounded: past this the oldest is forgotten (left as the system keeps it), never closed. */
const MOSTRADOS_MAX = 200
const mostrados: Mostrado[] = []

/** Called where a notice is shown (`showSystemNotice`). Only notices about a conversation, with a time. */
export function registarAvisoMostrado(aviso: Mostrado): void {
  mostrados.push(aviso)
  if (mostrados.length > MOSTRADOS_MAX) mostrados.splice(0, mostrados.length - MOSTRADOS_MAX)
}

/** Close the notices of what `marca` says is read. Returns how many. Each closes once. */
export function fecharAvisosLidos(marca: MarcaDeLeitura): number {
  const porAnfitriao = new Map<(ids: string[]) => void, string[]>()
  let fechados = 0
  for (let i = mostrados.length - 1; i >= 0; i--) {
    const aviso = mostrados[i]!
    if (aviso.at > marca(aviso.canal, aviso.sala)) continue
    mostrados.splice(i, 1)
    fechados++
    if (aviso.fecharNoAnfitriao) {
      const ids = porAnfitriao.get(aviso.fecharNoAnfitriao) ?? []
      ids.unshift(aviso.id)
      porAnfitriao.set(aviso.fecharNoAnfitriao, ids)
    } else {
      try {
        aviso.fechar?.()
      } catch {
        // A notice the system already took away: nothing to close.
      }
    }
  }
  for (const [fechar, ids] of porAnfitriao) fechar(ids)
  return fechados
}

/** Forget every tracked notice (a lock, an account switch, tests). Nothing is closed. */
export function esquecerAvisosMostrados(): void {
  mostrados.length = 0
}
