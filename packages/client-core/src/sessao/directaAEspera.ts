/*
  A direct that waits for the other person (Erro 612, 14/12/2026).

  The server says the direct is ours and already used, and this device has no
  group for it: the device forgot it, its vault was restored, or it is a phone
  the main device never seated there. Only a member can seat it again: the
  other person, or a sibling of this account. When none of them is online the
  seat request goes unanswered.

  Until 1.4.13 `openDirect` then threw 612, and the person could not write to a
  friend who was offline. Now the direct opens, and waits:
   - its seat request is kept in `lugaresPorPedir`, so it is asked again when a
     member comes online (`#askSeatsOnPresence`), and on its back-off;
   - its card says it is a direct with that person, so the request finds the
     person's presence (`#parDoCanal`) and the interface draws a direct;
   - a message sent there is held, never failed (`DIRECTA_A_ESPERA`): the outbox
     keeps it and sends it when the seat arrives.
  No frame changes: this is the request every device already makes.
*/

import type { Payload } from "@enclave/protocol"
import type { Vault, VaultContents } from "../vault.js"

/**
 * The key of a send held in a direct that waits for the other person. The same
 * words as Erro 612 had, because it is the same state; the interface no longer
 * shows it as a failure but as a message that waits (`useOutbox`).
 */
export const DIRECTA_A_ESPERA = "this conversation is waiting for the other person"

/** Keep the direct as one that waits for its seat. Writes only what is missing. */
export async function guardarDirectaAEspera(vault: Vault, channel: string, par: string, agora = Date.now()): Promise<void> {
  if (!vault.unlocked) return
  await vault.update((contents) => {
    if (contents.lugaresPorPedir?.[channel] === undefined) {
      contents.lugaresPorPedir = { ...contents.lugaresPorPedir, [channel]: { desde: agora, tentativas: 0, proxima: 0 } }
    }
    if (contents.fichasDosCanais?.[channel] === undefined) {
      contents.fichasDosCanais = { ...contents.fichasDosCanais, [channel]: { tipo: "directa", par } }
    }
  })
}

/** A direct with no group here whose seat this device still waits for. */
export function eDirectaAEspera(contents: VaultContents, channel: string, temGrupo: boolean): boolean {
  if (temGrupo) return false
  return contents.lugaresPorPedir?.[channel] !== undefined && contents.fichasDosCanais?.[channel]?.tipo === "directa"
}

/**
 * The send guard of a direct that waits. `true`: drop it without a word (typing,
 * a buzz). `false`: not a waiting direct. What is said throws `DIRECTA_A_ESPERA`.
 */
export function reterNaDirectaAEspera(contents: VaultContents, channel: string, temGrupo: boolean, payload: Payload): boolean {
  if (!eDirectaAEspera(contents, channel, temGrupo)) return false
  if (payload.t === "typing" || payload.t === "buzz") return true
  throw new Error(DIRECTA_A_ESPERA, { cause: { channel } })
}
