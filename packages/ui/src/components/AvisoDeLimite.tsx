import { useContext, useState } from "react"
import { BridgeContext } from "../App.js"
import type { ContaNovaNaPonte } from "../hooks/useContaNova.js"
import type { AvisoDaContaNova } from "../lib/avisoDaContaNova.js"
import { strings } from "../strings.js"
import { LimitesDaContaNova } from "./LimitesDaContaNova.js"

/**
 * A new account's refusal, in the place where the person acted (1.4.16, F21).
 *
 * Never a pop-up and never a toast: one quiet line, with the code in the `title`,
 * and a discreet link to the sheet that says why ("Porquê este limite?", or
 * "Consultar limites" for the message rate). An `accao` (the friend request of a
 * private conversation) takes the place of the link.
 */
export function AvisoDeLimite({
  aviso,
  ligacao = "porque",
  accao,
}: {
  aviso: AvisoDaContaNova
  ligacao?: "porque" | "consultar" | undefined
  accao?: { rotulo: string; fazer: () => void } | undefined
}): React.JSX.Element {
  // Read without throwing: a card drawn outside the app (a test, a preview) still says the notice.
  const bridge = useContext(BridgeContext)
  const [conta, setConta] = useState<ContaNovaNaPonte | null>(null)
  const abrir = (): void => {
    void bridge?.session.contaNova?.().then(setConta, () => {})
  }
  return (
    <div className="field-note aviso-de-limite" role="status" title={aviso.titulo}>
      <span>{aviso.texto}</span>{" "}
      {accao ? (
        <button type="button" className="aviso-de-limite-accao" onClick={accao.fazer}>
          {accao.rotulo}
        </button>
      ) : (
        bridge?.session.contaNova && (
          <button type="button" className="aviso-de-limite-porque" onClick={abrir}>
            {ligacao === "consultar" ? strings.limitesDaConta.consultar : strings.limitesDaConta.porque}
          </button>
        )
      )}
      {conta && <LimitesDaContaNova conta={conta} onFechar={() => setConta(null)} />}
    </div>
  )
}
