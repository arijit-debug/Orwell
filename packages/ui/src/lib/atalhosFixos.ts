/**
 * The fixed keyboard shortcuts: one table, for the keyboard (`accaoDe` in
 * `hooks/useAtalhos.ts`) and for the list that shows them, so the list can
 * never name a key that does something else.
 *
 * Same notation as the voice shortcuts (`atalhosDeVoz.ts`): modifiers in a
 * fixed order ("Mod", "Alt", "Shift"), then the key. "Mod" is Ctrl, or Cmd on
 * macOS.
 *
 * **Why these keys (1.4.16).** `Mod+K` is "go to" in Slack, Discord and most
 * apps people already use. In a browser on Windows and Linux, Ctrl+K moves the
 * focus to the browser's search; the page may take it (`preventDefault`), and
 * it does so only while Orwell has the focus. No system shortcut on macOS or
 * Windows uses it.
 *
 * `Mod+/` opens the list, as in Slack and Google Docs; with or without Shift,
 * because on a Portuguese keyboard "/" is Shift+7. Esc and Shift+Esc mark as
 * read, as in Slack and Discord, and act LAST: whatever else uses Esc (a
 * dialog, a menu, a reply) takes it first (see `useAtalhos`).
 */

/** The fixed commands. Each one is a key of `Atalhos` in `hooks/useAtalhos.ts`. */
export type AtalhoFixo =
  | "canalAnterior"
  | "canalSeguinte"
  | "saltarPara"
  | "marcarSalaLida"
  | "marcarComunidadeLida"
  | "abrirAtalhos"

export interface LinhaFixa {
  accao: AtalhoFixo
  /** Every combination that gives the command. The first one is the one shown. */
  combinacoes: readonly string[]
}

export const ATALHOS_FIXOS: readonly LinhaFixa[] = [
  // Shift does not change the arrows: it never did (before this table, `accaoDe` ignored it).
  { accao: "canalAnterior", combinacoes: ["Alt+ArrowUp", "Alt+Shift+ArrowUp"] },
  { accao: "canalSeguinte", combinacoes: ["Alt+ArrowDown", "Alt+Shift+ArrowDown"] },
  { accao: "saltarPara", combinacoes: ["Mod+K"] },
  { accao: "marcarSalaLida", combinacoes: ["Escape"] },
  { accao: "marcarComunidadeLida", combinacoes: ["Shift+Escape"] },
  { accao: "abrirAtalhos", combinacoes: ["Mod+/", "Mod+Shift+/"] },
]

/** The fixed commands that Esc gives: they act after every other listener. */
export const ATALHOS_DO_ESC: ReadonlySet<AtalhoFixo> = new Set(["marcarSalaLida", "marcarComunidadeLida"])

/** The four groups of the shortcuts list (`FolhaDeAtalhos`). */
export type GrupoDaFolha = "navegacao" | "mensagens" | "formatacao" | "voz"

/** A key of `strings.atalhos` that names one row. */
export type TextoDaLinha =
  | "salaAcima"
  | "salaAbaixo"
  | "saltar"
  | "marcarSala"
  | "marcarComunidade"
  | "estaLista"
  | "editarUltima"
  | "responder"
  | "enviar"
  | "novaLinha"

/**
 * The fixed rows of the shortcuts list, in order. The commands above show the
 * first combination of their line, read from `ATALHOS_FIXOS`; the four keys
 * the message list and the text box own (the up arrow, R, Enter and
 * Shift+Enter) are written here, next to them, and only shown.
 */
const primeira = (accao: AtalhoFixo): string => ATALHOS_FIXOS.find((linha) => linha.accao === accao)?.combinacoes[0] ?? ""

export const LINHAS_DA_FOLHA: readonly { grupo: GrupoDaFolha; texto: TextoDaLinha; combinacao: string }[] = [
  { grupo: "navegacao", texto: "salaAcima", combinacao: primeira("canalAnterior") },
  { grupo: "navegacao", texto: "salaAbaixo", combinacao: primeira("canalSeguinte") },
  { grupo: "navegacao", texto: "saltar", combinacao: primeira("saltarPara") },
  { grupo: "mensagens", texto: "marcarSala", combinacao: primeira("marcarSalaLida") },
  { grupo: "mensagens", texto: "marcarComunidade", combinacao: primeira("marcarComunidadeLida") },
  { grupo: "mensagens", texto: "estaLista", combinacao: primeira("abrirAtalhos") },
  // Owned by the text box (`Composer.tsx`): the up arrow with the box empty (P4.1, F5).
  { grupo: "mensagens", texto: "editarUltima", combinacao: "ArrowUp" },
  // Owned by the message with the focus (`Timeline.tsx`).
  { grupo: "mensagens", texto: "responder", combinacao: "R" },
  { grupo: "mensagens", texto: "enviar", combinacao: "Enter" },
  { grupo: "mensagens", texto: "novaLinha", combinacao: "Shift+Enter" },
]

/**
 * Combinations a voice shortcut cannot take: Orwell uses them (1.4.16).
 *
 * `Mod+Shift+/` is there because on a Portuguese keyboard "/" is Shift+7. The
 * two with Escape cannot be recorded anyway (Esc cancels the recorder); they
 * are listed so the list says everything Orwell keeps.
 *
 * Only the recorder reads this. A map already saved with one of them stays as
 * it is, and the person's choice wins (see `accaoDe`).
 */
export const COMBINACOES_RESERVADAS: readonly string[] = ["Mod+K", "Mod+/", "Mod+Shift+/", "Escape", "Shift+Escape"]

export function combinacaoReservada(combinacao: string): boolean {
  return COMBINACOES_RESERVADAS.includes(combinacao)
}

const SO_MODIFICADORES = new Set(["Control", "Meta", "Alt", "Shift", "AltGraph", "CapsLock", "Fn", "OS"])

/**
 * The combination of a keyboard event, in the table's notation.
 *
 * Not `combinacaoDeEvento` from `atalhosDeVoz.ts`: that one refuses Escape,
 * on purpose (a voice shortcut cannot take it), and this table holds it.
 */
export function combinacaoFixaDe(event: {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
}): string | null {
  if (!event.key || SO_MODIFICADORES.has(event.key)) return null
  const partes: string[] = []
  if (event.ctrlKey === true || event.metaKey === true) partes.push("Mod")
  if (event.altKey === true) partes.push("Alt")
  if (event.shiftKey === true) partes.push("Shift")
  partes.push(event.key.length === 1 ? event.key.toUpperCase() : event.key)
  return partes.join("+")
}

const ACCAO_DA_COMBINACAO = new Map<string, AtalhoFixo>(
  ATALHOS_FIXOS.flatMap((linha) => linha.combinacoes.map((combinacao) => [combinacao, linha.accao] as const)),
)

/** Which fixed command this event is, if any. */
export function atalhoFixoDe(event: {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
}): AtalhoFixo | null {
  const combinacao = combinacaoFixaDe(event)
  return combinacao === null ? null : (ACCAO_DA_COMBINACAO.get(combinacao) ?? null)
}
