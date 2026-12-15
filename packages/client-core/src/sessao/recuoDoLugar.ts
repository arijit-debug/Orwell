/*
  A pending seat asks again when the server says so (Erro 612, 14/12/2026).

  The server holds back a seat request made too often in one channel (A-076) and
  says when the next one goes out: `channel.rejoin.sent.retryAfterMs`, at most its
  ten-minute window. The pending seats (`lugaresPorPedir`) did not read it: a
  request refused at the moment a member came online waited for the device's own
  back-off, up to thirty minutes, and the member could be gone by then.

  Now a refused request of a pending seat is asked again when the wait is over.
  A few times in a row at most: the server answers the same way to a device with
  no key package, which it passes on by itself when the device publishes, and
  asking every minute for that would be the noise A-076 removed.
*/

import { soltar } from "./pecas.js"

/** Never wait longer than the server's back-off window, whatever the receipt says. */
export const RECUO_DO_LUGAR_MAX_MS = 10 * 60_000
/** Past the server's instant, so the request does not land a moment early. */
export const FOLGA_DO_RECUO_MS = 100
/** Timed requests in a row, per channel, with no request passed on in between. */
export const RECUOS_SEGUIDOS = 3
/** Channels remembered. A device has far fewer seats to ask for. */
const CANAIS_GUARDADOS = 512

export interface PortaDoRecuo {
  /** The channel is a seat this device still waits for (no group yet). */
  pendente(canal: string): boolean
  /** Send the seat request now. */
  pedir(canal: string): void
}

export class RecuoDosLugares {
  readonly #porta: PortaDoRecuo
  /** When each pending seat was last asked for because a member came online. The session keeps its floor here (`#askSeatsOnPresence`). */
  readonly porPresenca = new Map<string, number>()
  readonly #canais = new Map<string, { relogio: ReturnType<typeof setTimeout> | null; seguidos: number }>()

  constructor(porta: PortaDoRecuo) {
    this.#porta = porta
  }

  /** The receipt of a seat request (`channel.rejoin.sent`). */
  aoRecibo(canal: string, retryAfterMs: number | undefined): void {
    const estado = this.#canais.get(canal)
    if (retryAfterMs === undefined) {
      // Passed on: the next refusal starts a new series. A timer already armed stays.
      if (estado !== undefined && estado.relogio === null) this.#canais.delete(canal)
      else if (estado !== undefined) estado.seguidos = 0
      return
    }
    if (!this.#porta.pendente(canal)) return
    // One timer per channel: a second refusal inside the wait names the same instant.
    if (estado !== undefined && (estado.relogio !== null || estado.seguidos >= RECUOS_SEGUIDOS)) return
    if (estado === undefined && this.#canais.size >= CANAIS_GUARDADOS) return
    const seguidos = (estado?.seguidos ?? 0) + 1
    const espera = Math.min(Math.max(retryAfterMs, 0), RECUO_DO_LUGAR_MAX_MS) + FOLGA_DO_RECUO_MS
    const relogio = soltar(
      setTimeout(() => {
        const agora = this.#canais.get(canal)
        if (agora !== undefined) agora.relogio = null
        if (this.#porta.pendente(canal)) this.#porta.pedir(canal)
        else this.#canais.delete(canal)
      }, espera),
    )
    this.#canais.set(canal, { relogio, seguidos })
  }

  /** Stop every timer (the session closes). */
  largar(): void {
    for (const estado of this.#canais.values()) if (estado.relogio !== null) clearTimeout(estado.relogio)
    this.#canais.clear()
  }
}
