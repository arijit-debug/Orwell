import type { ItemDaCaixaLido } from "../denuncia.js"
import type { VaultContents } from "../vault.js"

/*
  The vault bookkeeping of the reports mailbox: which ids were told to the
  server, and which copies wait to be opened. Moved out of `session.ts`
  unchanged (1.4.15).
*/

/**
 * Rewrites `copiasPorAbrir` with the copies that the mailbox brought and this
 * device did not open, minus those that already arrived from a sibling.
 */
export function contarPorAbrir(contents: VaultContents, porAbrir: readonly ItemDaCaixaLido[]): void {
  const jaCa = new Set(Object.values(contents.denuncias ?? {}).flatMap((lista) => lista.map((d) => d.id)))
  const mapa: Record<string, string> = {}
  for (const item of porAbrir) if (!jaCa.has(item.id)) mapa[item.id] = item.canal
  if (Object.keys(mapa).length > 0) contents.copiasPorAbrir = mapa
  else delete contents.copiasPorAbrir
}

/** Takes the ids already told to the server from the vault, and puts the ones seen now. The cap is from the request (200). */
export function marcarVistos(contents: VaultContents, ditos: readonly string[], vistos: readonly string[]): void {
  const jaDitos = new Set(ditos)
  const fica = (contents.caixaVista ?? []).filter((id) => !jaDitos.has(id))
  for (const id of vistos) if (!fica.includes(id)) fica.push(id)
  if (fica.length > 0) contents.caixaVista = fica.slice(-200)
  else delete contents.caixaVista
}
