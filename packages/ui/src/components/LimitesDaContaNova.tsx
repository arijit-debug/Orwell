import { useId } from "react"
import type { ContaNovaNaPonte } from "../hooks/useContaNova.js"
import { limitesDaContaNova } from "../lib/limitesDaContaNova.js"
import { strings } from "../strings.js"
import { Button } from "./Button.js"
import { Modal } from "./Modal.js"

/**
 * The limits of a new account, named, with when each ends (1.4.13). Opened from the
 * "Your account is new" notice, which used to say only "Some features open in 24 h".
 */
export function LimitesDaContaNova({ conta, onFechar }: { conta: ContaNovaNaPonte; onFechar: () => void }): React.JSX.Element {
  const titulo = useId()
  const linhas = limitesDaContaNova(conta, Date.now())
  return (
    <Modal className="sheet narrow" labelledBy={titulo} onClose={onFechar}>
      <header className="sheet-header">
        <h2 id={titulo}>{strings.contaNova.limitesTitulo}</h2>
        <Button variant="ghost" type="button" onClick={onFechar}>
          {strings.common.close}
        </Button>
      </header>
      <p className="field-note">{strings.contaNova.limitesLead}</p>
      <ul className="limites-da-conta-nova">
        {linhas.map((linha) => (
          <li key={linha}>{linha}</li>
        ))}
      </ul>
    </Modal>
  )
}
