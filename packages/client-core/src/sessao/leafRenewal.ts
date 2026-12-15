import { ENCLAVE_LEAF_EXTENSIONS, deviceKeyAtLeaf, leafDeclares, memberAccounts, type GroupSession } from "@enclave/crypto"
import { EXTENSAO_LIGACAO_DE_CONVITE, toBase64 } from "@enclave/protocol"
import type { VaultContents } from "../vault.js"

/**
 * Leaves that say less than their device can do (the fix of Error 384 for a founder alone on
 * the newest version).
 *
 * A leaf carries the capabilities of the client that WROTE it. Two things kept it old after
 * the device updated: every commit copies the capabilities of the leaf it replaces, and
 * the key packages a device published before it updated stay on the server until someone
 * claims them. So the invite-link gate read "an administrator uses an older version" for
 * a community founded before 1.4.11, and for a new one when another device of the
 * founder was seated from an old key package.
 *
 * The repair has two halves, both by the device itself, which is the only one that knows
 * what it can do: it writes its own leaf again (`renewOwnLeaf` in the crypto package, called
 * from `InviteLinks`), and at login it replaces the key packages it published with an
 * older set of capabilities (`poolIsFromAnOlderClient`).
 */

/** A leaf that closes the invite-link gate: whose it is, and the device key in the leaf (base64). */
export interface StaleLeaf {
  address: string
  device: string
}

/**
 * The leaves of the accounts that `manda` (founder or administrator) that do not declare the
 * invite-link capability. Empty: the gate is open.
 */
export function staleLeaves(grupo: GroupSession, manda: (address: string) => boolean): StaleLeaf[] {
  const arvore = grupo.state.ratchetTree
  const antigas: StaleLeaf[] = []
  for (const [address, folhas] of memberAccounts(arvore)) {
    if (!manda(address)) continue
    for (const folha of folhas) {
      if (leafDeclares(arvore, folha, EXTENSAO_LIGACAO_DE_CONVITE)) continue
      const chave = deviceKeyAtLeaf(arvore, folha)
      antigas.push({ address, device: chave ? toBase64(chave) : "" })
    }
  }
  return antigas
}

/** The vault field that says which capabilities the key packages on the server were made with. */
interface WithPoolCapabilities {
  capacidadesDaReserva?: string
}

/** What this client declares, as the note keeps it. Read when asked, not when the module loads. */
function declaredNow(): string {
  return [...ENCLAVE_LEAF_EXTENSIONS].sort((a, b) => a - b).join(",")
}

/**
 * Whether the key packages this device keeps on the server were made by a client that
 * declared something else. A vault from before this fix has no note: its pool is replaced once.
 */
export function poolIsFromAnOlderClient(contents: VaultContents): boolean {
  return (contents as VaultContents & WithPoolCapabilities).capacidadesDaReserva !== declaredNow()
}

/** The pool on the server was replaced by this client: noted, and saved with the next vault write. */
export function notePoolIsCurrent(contents: VaultContents): void {
  ;(contents as VaultContents & WithPoolCapabilities).capacidadesDaReserva = declaredNow()
}
