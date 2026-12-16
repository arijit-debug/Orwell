import { useId, useRef } from "react"
import { TAMANHOS_DO_TEXTO, type TamanhoDoTexto } from "../../hooks/usePrefs.js"
import { plataformaDoTeclado } from "../../lib/atalhosDeVoz.js"
import { strings } from "../../strings.js"

/**
 * "Text size" in Settings, Account (1.4.16, P16.3).
 *
 * A radio group of four steps, with the keys of any radio group: one stop for
 * Tab (the checked one), and the arrows move and choose. The choice applies at
 * once (`applyPrefs` writes `data-texto` on the root), so the sample line below
 * already shows it. The choice is this device's: it does not travel.
 *
 * In the desktop app one more line says the zoom keys (`apps/client/src/main/zoom.ts`).
 */
export function TamanhoDoTextoNasDefinicoes({
  valor,
  onMudar,
  noComputador,
}: {
  valor: TamanhoDoTexto
  onMudar: (valor: TamanhoDoTexto) => void
  /** The desktop app's bridge: only there do the zoom keys work. */
  noComputador: boolean
}): React.JSX.Element {
  const grupo = useRef<HTMLDivElement>(null)
  const titulo = useId()
  const escolher = (novo: TamanhoDoTexto): void => {
    onMudar(novo)
    // The focus follows the choice, as in any radio group.
    grupo.current?.querySelector<HTMLElement>(`[data-passo="${novo}"]`)?.focus()
  }
  const aoTeclar = (event: React.KeyboardEvent, passo: TamanhoDoTexto): void => {
    const ultimo = TAMANHOS_DO_TEXTO.length - 1
    const destino =
      event.key === "ArrowRight" || event.key === "ArrowDown"
        ? Math.min(ultimo, passo + 1)
        : event.key === "ArrowLeft" || event.key === "ArrowUp"
          ? Math.max(0, passo - 1)
          : event.key === "Home"
            ? 0
            : event.key === "End"
              ? ultimo
              : null
    if (destino === null) return
    event.preventDefault()
    if (destino !== passo) escolher(destino as TamanhoDoTexto)
  }
  const mod = plataformaDoTeclado() === "mac" ? "⌘" : "Ctrl"
  return (
    <section className="card settings-card">
      <h2 id={titulo}>{strings.settings.textSize}</h2>
      <div ref={grupo} className="choice-row" role="radiogroup" aria-labelledby={titulo}>
        {TAMANHOS_DO_TEXTO.map((passo) => (
          <button
            key={passo}
            type="button"
            role="radio"
            data-passo={passo}
            aria-checked={valor === passo}
            tabIndex={valor === passo ? 0 : -1}
            className={valor === passo ? "chip on" : "chip"}
            onClick={() => escolher(passo)}
            onKeyDown={(event) => aoTeclar(event, passo)}
          >
            {strings.settings.textSizes[passo]}
          </button>
        ))}
      </div>
      {/* The size of a message line, so the sample reads as the conversation will. */}
      <p className="settings-amostra-do-texto" data-texto={valor} style={{ fontSize: "var(--font-base)" }}>
        {strings.settings.textSizeSample}
      </p>
      <p className="field-note">{strings.settings.textSizeHint}</p>
      {noComputador && <p className="field-note">{strings.settings.zoomHint(mod)}</p>}
    </section>
  )
}
