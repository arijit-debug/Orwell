import { strings } from "../../strings.js"

/** The one limit of the title field (1.4.16, F20). The schema takes 200; the field asks less. */
export const TITULO_MAXIMO = 120

/**
 * The title of a post (1.4.16, F20): the same field in every post composer, the personal feed
 * (computer and phone) and a community feed room. Only a short placeholder: the field explains
 * nothing, and a post without a title shows no title anywhere (founder, 16/12).
 */
export function CampoDoTitulo({ valor, onValor, desligado = false }: { valor: string; onValor: (valor: string) => void; desligado?: boolean }): React.JSX.Element {
  return (
    <input
      className="post-title-input"
      value={valor}
      placeholder={strings.social.titlePlaceholder}
      aria-label={strings.social.titlePlaceholder}
      maxLength={TITULO_MAXIMO}
      autoComplete="off"
      disabled={desligado}
      onChange={(event) => onValor(event.target.value)}
    />
  )
}
