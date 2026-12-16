import { useCallback, useEffect, useRef } from "react"
import type { ConviteLido, DestinoDoConvite, NomeDoConvite } from "../lib/conviteDeArranque.js"

/**
 * The invite a NEW account answered at the create screen (1.4.16 F10a).
 *
 * The create screen of a page opened with a community invite has a ticked box,
 * "Join the community of this invite". `escolher` takes that answer when the
 * account is in:
 *
 * - no: the invite is dropped at once (`resolvido`);
 * - yes: once online, with the seal's name in hand, the invite is followed by
 *   the same path as the dialog's "Join" (`seguir`), and the dialog is skipped.
 *
 * Only for the account created in this page load: the answer is a ref, never
 * stored. An account that already existed, and an invite of another server,
 * get `ConviteChegado` as before.
 */
export function useConviteDaContaNova({
  conviteAEspera,
  haConvite,
  destino,
  nome,
  online,
  seguir,
  resolvido,
}: {
  conviteAEspera: ConviteLido | null
  /** A long or a short invite is still waiting. */
  haConvite: boolean
  destino: DestinoDoConvite | null
  /** The seal's name, as the dialog waits for it. */
  nome: { link: string; nome: NomeDoConvite | null } | null
  online: boolean
  seguir: (convite: ConviteLido, nome: NomeDoConvite | null) => void
  resolvido: () => void
}): { escolher: (entrar: boolean | undefined) => void; saltaODialogo: boolean } {
  const resposta = useRef<boolean | null>(null)
  const seguirAgora = useRef(seguir)
  seguirAgora.current = seguir

  const escolher = useCallback(
    (entrar: boolean | undefined) => {
      resposta.current = entrar ?? null
      if (entrar === false) {
        resposta.current = null
        resolvido()
      }
    },
    [resolvido],
  )

  useEffect(() => {
    if (resposta.current !== true) return
    // The invite went another way (a failed short link, a decline): the yes goes with it.
    if (!haConvite) {
      resposta.current = null
      return
    }
    if (!conviteAEspera || !destino || !online) return
    // Another server, or already there: the usual path, which says why.
    if (destino.que !== "redimir") {
      resposta.current = null
      return
    }
    if (nome?.link !== destino.link) return
    resposta.current = null
    seguirAgora.current(conviteAEspera, nome.nome)
    resolvido()
  }, [haConvite, conviteAEspera, destino, nome, online, resolvido])

  return { escolher, saltaODialogo: resposta.current === true && destino?.que === "redimir" }
}
