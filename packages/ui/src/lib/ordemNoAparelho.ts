import { PREFERENCIA_ORDEM_DAS_COMUNIDADES } from "./ordemDasComunidades.js"

/**
 * The rail order, kept on this device at once (1.4.14, owner).
 *
 * The order is an account preference (`comunidades.ordem`): the core keeps it in the vault and
 * sends it to the other devices. The vault is written a few seconds after a change, so a reload
 * in between lost the new order. Now each change is also written here, synchronously, with its
 * time. On start (`ligarEstadoDaConta`, `sementes`) this copy goes to the account WITH that
 * time: the core keeps the newest mark (`fundirPreferencias`), so the copy wins only when it is
 * newer than what the account has, and a newer order from another device still wins. No
 * protocol change: it is the same preference, sent the way a seed is.
 *
 * One record per account on the device, by address. Browser storage can fail (private mode,
 * blocked): then nothing is kept, and the account path works as before.
 */

const PREFIXO = "enclave.ordemDasComunidades:"

export interface OrdemGuardada {
  valor: string
  at: number
}

function armazem(): Storage | undefined {
  try {
    return typeof localStorage === "undefined" ? undefined : localStorage
  } catch {
    return undefined
  }
}

/** Keep the order this account just chose, now. */
export function guardarOrdemNoAparelho(conta: string, valor: string, at = Date.now()): void {
  try {
    armazem()?.setItem(PREFIXO + conta, JSON.stringify({ valor, at } satisfies OrdemGuardada))
  } catch {
    // Full or blocked: the account still has it, a few seconds later.
  }
}

/** The order this device kept for this account, or null. Anything malformed is none. */
export function lerOrdemNoAparelho(conta: string): OrdemGuardada | null {
  try {
    const cru = armazem()?.getItem(PREFIXO + conta)
    if (!cru) return null
    const lido = JSON.parse(cru) as Partial<OrdemGuardada>
    if (typeof lido.valor !== "string" || typeof lido.at !== "number" || !Number.isFinite(lido.at) || lido.at < 0) return null
    return { valor: lido.valor, at: Math.floor(lido.at) }
  } catch {
    return null
  }
}

/** The seed for the account on start: this device's copy, with its own time. */
export function sementesDaOrdem(conta: string | null): { chave: string; valor: string; at: number }[] {
  const guardada = conta ? lerOrdemNoAparelho(conta) : null
  return guardada ? [{ chave: PREFERENCIA_ORDEM_DAS_COMUNIDADES, valor: guardada.valor, at: guardada.at }] : []
}
