import { useEffect, useId, useMemo, useState, type KeyboardEvent } from "react"
import { Modal } from "../../components/Modal.js"
import { procurarDestinos, type Destino } from "../../lib/saltarPara.js"
import { strings } from "../../strings.js"

/**
 * "Go to" (Mod+K, 1.4.16): a field and a list, the combobox pattern.
 *
 * The focus stays in the field; the arrows move the chosen line
 * (`aria-activedescendant`), Enter opens it, Esc closes and `Modal` gives the
 * focus back to where it was. The candidates come from this device only, and
 * the text never leaves this component. See `lib/saltarPara.ts`.
 */
export function SaltarPara({
  destinos,
  recentes,
  onIr,
  onFechar,
}: {
  destinos: readonly Destino[]
  recentes: readonly string[]
  onIr: (destino: Destino) => void
  onFechar: () => void
}): React.JSX.Element {
  const [texto, setTexto] = useState("")
  const [escolhido, setEscolhido] = useState(0)
  const id = useId()
  const linhas = useMemo(() => procurarDestinos(destinos, texto, recentes), [destinos, texto, recentes])
  const activo = linhas.length === 0 ? -1 : Math.min(escolhido, linhas.length - 1)
  const idDaLinha = (indice: number): string => `${id}-opcao-${indice}`
  const semTexto = texto.trim() === ""

  // The chosen line stays in view while the arrows move it.
  useEffect(() => {
    if (activo < 0) return
    document.getElementById(idDaLinha(activo))?.scrollIntoView?.({ block: "nearest" })
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the id is stable
  }, [activo])

  const aoTeclar = (event: KeyboardEvent<HTMLInputElement>): void => {
    // An input method still composing owns the keys.
    if (event.nativeEvent.isComposing) return
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault()
      if (linhas.length === 0) return
      const passo = event.key === "ArrowDown" ? 1 : -1
      setEscolhido((activo + passo + linhas.length) % linhas.length)
      return
    }
    if (event.key === "Enter") {
      event.preventDefault()
      const destino = linhas[activo]
      if (destino) onIr(destino)
    }
  }

  return (
    <Modal className="prompt saltar-para" labelledBy={`${id}-titulo`} onClose={onFechar}>
      <h2 id={`${id}-titulo`}>{strings.saltar.titulo}</h2>
      <input
        className="saltar-para-campo"
        role="combobox"
        aria-label={strings.saltar.campo}
        placeholder={strings.saltar.campo}
        aria-expanded={linhas.length > 0}
        aria-controls={`${id}-lista`}
        aria-autocomplete="list"
        aria-activedescendant={activo >= 0 ? idDaLinha(activo) : undefined}
        autoComplete="off"
        spellCheck={false}
        autoFocus
        value={texto}
        onChange={(event) => {
          setTexto(event.target.value)
          setEscolhido(0)
        }}
        onKeyDown={aoTeclar}
      />
      {semTexto && linhas.length > 0 && (
        <p className="saltar-para-seccao" id={`${id}-recentes`}>
          {strings.saltar.recentes}
        </p>
      )}
      <ul
        className="saltar-para-lista"
        role="listbox"
        id={`${id}-lista`}
        aria-label={semTexto ? strings.saltar.recentes : strings.saltar.titulo}
      >
        {linhas.map((destino, indice) => (
          <li
            key={destino.chave}
            id={idDaLinha(indice)}
            role="option"
            aria-selected={indice === activo}
            data-chave={destino.chave}
            className="saltar-para-linha"
            // The focus stays in the field: a click must not take it.
            onMouseDown={(event) => event.preventDefault()}
            onMouseMove={() => {
              if (indice !== activo) setEscolhido(indice)
            }}
            onClick={() => onIr(destino)}
          >
            <span className="saltar-para-nome">
              {destino.tipo === "sala" && destino.comunidade !== undefined
                ? strings.saltar.salaEm(destino.nome, destino.comunidade)
                : destino.nome}
            </span>
            <span className="saltar-para-tipo">{strings.saltar.tipos[destino.tipo]}</span>
          </li>
        ))}
      </ul>
      {!semTexto && linhas.length === 0 && (
        <p className="saltar-para-vazio" role="status">
          {strings.saltar.vazio}
        </p>
      )}
      <p className="saltar-para-ajuda">{strings.saltar.ajuda}</p>
    </Modal>
  )
}
