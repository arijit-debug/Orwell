import type { OrdemDoExplorar } from "@enclave/protocol"

/**
 * The Explore sort, kept on this device (1.4.16, P20). It is a habit of the
 * device, not of the account: it never travels (it is not in
 * `PREFERENCIAS_QUE_VIAJAM`). Storage can be missing or refuse (private
 * window, blocked site data): then the sort starts at "Trending" and the
 * screen works the same.
 */
export const CHAVE_DA_ORDEM_DO_EXPLORAR = "orwell:explorar:ordem"

export const ORDENS_DO_EXPLORAR: readonly OrdemDoExplorar[] = ["tendencias", "novas", "membros"]

/** The stored sort. Nothing stored, a value this version does not know, or no storage: "tendencias". */
export function lerOrdemDoExplorar(): OrdemDoExplorar {
  try {
    const guardada = localStorage.getItem(CHAVE_DA_ORDEM_DO_EXPLORAR)
    return ORDENS_DO_EXPLORAR.find((o) => o === guardada) ?? "tendencias"
  } catch {
    return "tendencias"
  }
}

/** Keep the sort for the next time Explore opens on this device. */
export function guardarOrdemDoExplorar(ordem: OrdemDoExplorar): void {
  try {
    localStorage.setItem(CHAVE_DA_ORDEM_DO_EXPLORAR, ordem)
  } catch {
    // No storage: the sort is only for this visit. See the comment at the top.
  }
}
