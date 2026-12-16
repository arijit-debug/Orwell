import type { OrdemDoExplorar } from "@enclave/protocol"
import { useId } from "react"
import { RoomIcon } from "../../components/RoomIcon.js"
import { ORDENS_DO_EXPLORAR } from "../../lib/ordemDoExplorar.js"
import { strings } from "../../strings.js"

/** A community this account manages and that is public in Explore (1.4.16, P20). */
export interface ComunidadeGerida {
  canal: string
  nome: string
  icone?: string | undefined
}

/**
 * The sort, as a radio group (1.4.9): a column on a computer, a row of chips on
 * a phone. Every arrow key moves it, so both shapes answer the keys a person
 * expects, and focus follows the checked radio.
 */
export function SeletorDaOrdem({
  ordem,
  onOrdem,
  orientacao,
  className,
  classeDoBotao,
}: {
  ordem: OrdemDoExplorar
  onOrdem: (ordem: OrdemDoExplorar) => void
  orientacao: "vertical" | "horizontal"
  className: string
  classeDoBotao: string
}): React.JSX.Element {
  const base = useId()
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>): void => {
    const at = ORDENS_DO_EXPLORAR.indexOf(ordem)
    let next: number
    if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (at - 1 + ORDENS_DO_EXPLORAR.length) % ORDENS_DO_EXPLORAR.length
    else if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (at + 1) % ORDENS_DO_EXPLORAR.length
    else return
    event.preventDefault()
    onOrdem(ORDENS_DO_EXPLORAR[next]!)
    event.currentTarget.ownerDocument.getElementById(`${base}-ordem-${ORDENS_DO_EXPLORAR[next]}`)?.focus()
  }
  return (
    <div className={className} role="radiogroup" aria-label={strings.explore.sortLabel} aria-orientation={orientacao} onKeyDown={onKeyDown}>
      {ORDENS_DO_EXPLORAR.map((o) => (
        <button
          key={o}
          id={`${base}-ordem-${o}`}
          type="button"
          role="radio"
          className={classeDoBotao}
          aria-checked={o === ordem}
          tabIndex={o === ordem ? 0 : -1}
          onClick={() => onOrdem(o)}
        >
          {strings.explore.sort[o]}
        </button>
      ))}
    </div>
  )
}

/**
 * "Your public communities": the rows, or how to list one. Each row opens the
 * community's Properties on the Invites tab, where its Explore section is.
 */
export function ListaDasTuas({ geridas, onGerir }: { geridas: readonly ComunidadeGerida[]; onGerir: (canal: string) => void }): React.JSX.Element {
  const text = strings.explore
  if (geridas.length === 0) {
    return (
      <div className="explorar-tuas-vazia">
        <p className="explorar-tuas-vazia-titulo">{text.yoursEmptyTitle}</p>
        <p className="hint">{text.yoursEmptyBody}</p>
      </div>
    )
  }
  return (
    <ul className="explorar-tuas">
      {geridas.map((g) => (
        <li key={g.canal}>
          <button type="button" className="explorar-tua" aria-label={text.yoursManage(g.nome)} onClick={() => onGerir(g.canal)}>
            <RoomIcon channel={g.canal} label={g.nome} size={28} icon={g.icone} />
            <span className="explorar-tua-nome">{g.nome}</span>
          </button>
        </li>
      ))}
    </ul>
  )
}

/**
 * The left column of Explore on a computer (1.4.16, P20): the sort, then "Your
 * public communities". Its own class (`.explorar-coluna`), never the channel
 * column (`aside.sidebar`), which Explore does not draw.
 *
 * `geridas` undefined: the host cannot read which communities are listed, and
 * the group is not drawn.
 */
export function ColunaDoExplorar({
  ordem,
  onOrdem,
  geridas,
  onGerir,
}: {
  ordem: OrdemDoExplorar
  onOrdem: (ordem: OrdemDoExplorar) => void
  geridas: readonly ComunidadeGerida[] | undefined
  onGerir: (canal: string) => void
}): React.JSX.Element {
  const text = strings.explore
  const base = useId()
  return (
    <nav className="explorar-coluna" aria-label={text.columnLabel}>
      <section className="explorar-coluna-grupo" aria-labelledby={`${base}-ordem`}>
        <h2 id={`${base}-ordem`}>{text.sortTitle}</h2>
        <SeletorDaOrdem ordem={ordem} onOrdem={onOrdem} orientacao="vertical" className="explorar-ordens" classeDoBotao="explorar-ordem" />
      </section>
      {geridas !== undefined && (
        <section className="explorar-coluna-grupo" aria-labelledby={`${base}-tuas`}>
          <h2 id={`${base}-tuas`}>{text.yoursTitle}</h2>
          <ListaDasTuas geridas={geridas} onGerir={onGerir} />
        </section>
      )}
    </nav>
  )
}
