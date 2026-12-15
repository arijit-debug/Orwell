/*
  The cap of a read mark against this device's clock, moved out of `session.ts`
  (its ceiling) unchanged.
*/
/**
 * How far ahead a read mark can go of this device's clock.
 *
 * The interface marks with the `sentAt` of the last message, which is the clock
 * of who sent it. A clock one year fast put the mark next year: since marks
 * only go up, the channel looked read until then, on this device and all its
 * siblings. One day covers any timezone and clocks set wrong, and cuts the rest.
 */
export const MARCA_DE_LIDO_FUTURO_MS = 24 * 60 * 60_000

export function limitarMarcaDeLido(at: number, agora = Date.now()): number {
  return Math.min(Math.floor(at), agora + MARCA_DE_LIDO_FUTURO_MS)
}

/** The same limit, for marks arriving from a sibling device. */
export function limitarMarcasDeLido(lidas: Readonly<Record<string, number>>): Record<string, number> {
  const agora = Date.now()
  const saida: Record<string, number> = {}
  for (const [channel, at] of Object.entries(lidas)) saida[channel] = limitarMarcaDeLido(at, agora)
  return saida
}
