import { useEffect } from "react"
import { fecharAvisosLidos, marcarLidasPelasConversas, type MarcaDeLeitura } from "../lib/avisosLidos.js"
import { useEstadoDaConta } from "../lib/estadoDaConta.js"
import type { AppNotification } from "../lib/notifications.js"
import { marcaDaSala, useLidasPorSala } from "../lib/porLerPorSala.js"

/**
 * Notifications read on open (1.4.14): when a read mark moves, here or from another device of
 * the account, the bell's entries and the system notices of what it read count as read. See
 * `lib/avisosLidos.ts`. The mark is the one the unread counts use: a room by `marcaDaSala`, a
 * conversation by its own mark.
 */
export function useLidoAoAbrir(
  notificacoes: AppNotification[],
  setNotificacoes: (mudar: (actual: AppNotification[]) => AppNotification[]) => void,
): void {
  const { lidas } = useEstadoDaConta()
  const porSala = useLidasPorSala()
  useEffect(() => {
    const marca: MarcaDeLeitura = (canal, sala) => (sala !== undefined ? marcaDaSala(porSala, lidas, canal, sala) : (lidas[canal] ?? 0))
    fecharAvisosLidos(marca)
  }, [lidas, porSala])
  // Also on each change of the bell: an entry from history can arrive after its conversation was read.
  useEffect(() => {
    const marca: MarcaDeLeitura = (canal, sala) => (sala !== undefined ? marcaDaSala(porSala, lidas, canal, sala) : (lidas[canal] ?? 0))
    if (marcarLidasPelasConversas(notificacoes, marca) !== notificacoes) setNotificacoes((actual) => marcarLidasPelasConversas(actual, marca))
  }, [lidas, porSala, notificacoes, setNotificacoes])
}
