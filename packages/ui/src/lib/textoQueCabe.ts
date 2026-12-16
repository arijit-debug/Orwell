/**
 * A one-line text shortened to a width, ending with an ellipsis (1.4.16).
 *
 * For the text box's placeholder at 320 px. Firefox forces `white-space:
 * pre-wrap` and `overflow: visible` on a text area's `::placeholder`, so the
 * `text-overflow: ellipsis` of `caixaDeEscrita.css` never reaches it there: the
 * placeholder wrapped and the second line was hidden, cut in the middle of a
 * word. The box shows the text this returns instead, in every engine.
 */
export const RETICENCIAS = "…"

/**
 * The longest start of `texto` that, with the ellipsis, measures `largura` or
 * less. A text that fits, or a width of 0 (no layout), stays whole.
 */
export function encurtarComReticencias(texto: string, largura: number, medir: (texto: string) => number): string {
  if (!(largura > 0) || medir(texto) <= largura) return texto
  let cabe = 0
  let naoCabe = texto.length
  // Binary search on the number of characters: a longer start never measures less.
  while (naoCabe - cabe > 1) {
    const meio = Math.floor((cabe + naoCabe) / 2)
    if (medir(texto.slice(0, meio).trimEnd() + RETICENCIAS) <= largura) cabe = meio
    else naoCabe = meio
  }
  return texto.slice(0, cabe).trimEnd() + RETICENCIAS
}

/** One canvas for every measure: creating one per keystroke would be waste. */
let contexto: CanvasRenderingContext2D | null | undefined

/** A pixel or two of slack: the canvas and the text area may round apart. */
const FOLGA_PX = 2

/**
 * The placeholder that fits in this text area's content box, on one line.
 * No layout (a test DOM, a hidden box) keeps the whole text.
 */
export function placeholderQueCabe(caixa: HTMLTextAreaElement, texto: string): string {
  if (caixa.clientWidth === 0) return texto
  const estilo = getComputedStyle(caixa)
  const largura = caixa.clientWidth - (parseFloat(estilo.paddingLeft) || 0) - (parseFloat(estilo.paddingRight) || 0) - FOLGA_PX
  contexto ??= document.createElement("canvas").getContext("2d")
  if (!contexto) return texto
  const medidor = contexto
  // The longhands, not `font`: Firefox can give the shorthand as "".
  medidor.font = `${estilo.fontStyle} ${estilo.fontWeight} ${estilo.fontSize} ${estilo.fontFamily}`
  return encurtarComReticencias(texto, largura, (parte) => medidor.measureText(parte).width)
}
