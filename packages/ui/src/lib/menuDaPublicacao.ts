import type { ChatMessage } from "../types.js"
import type { MenuItem } from "../screens/overlays/ContextMenu.js"
import { strings } from "../strings.js"

/**
 * The "…" menu of a post (1.4.16, F16), one list for the three places that have one: the own
 * profile's post sheet, the personal feed and a community feed room. The order follows the
 * message menu:
 *
 *   [staff entries of a feed room] ‖ Copy link · Copy text ‖ Edit · Delete post
 *
 * Copy link is always there when a link can be built. Copy text only with a caption. Edit only
 * where the host can edit (the personal feed, own posts). Delete is red, inside the menu, with
 * the confirmation the host already has; who may delete is the host's rule (own posts, or
 * `mayDeleteRoomPost` in a room).
 */
export interface ContextoDoMenuDaPublicacao {
  /** The link "Copy link" copies. `null`: no entry. */
  ligacao: string | null
  copiar: (texto: string) => Promise<void>
  avisar: (texto: string, tipo?: "error") => void
  /** Edit this post. Absent: no entry. */
  onEditar?: (() => void) | undefined
  /** Delete this post (the host asks first). Absent: no entry. */
  onApagar?: (() => void) | undefined
  /** Entries before the rest: the staff acts of a feed room. */
  antes?: readonly MenuItem[] | undefined
}

export function itensDoMenuDaPublicacao(post: ChatMessage, ctx: ContextoDoMenuDaPublicacao): MenuItem[] {
  const copiarE = (texto: string, feito: string) => (): void => {
    void ctx
      .copiar(texto)
      .then(() => ctx.avisar(feito))
      .catch(() => ctx.avisar(strings.common.copyFailed, "error"))
  }
  const antes = ctx.antes ?? []
  const legenda = post.payload.caption ?? ""
  const copias: MenuItem[] = [
    ...(ctx.ligacao !== null ? [{ label: strings.social.copyLink, onSelect: copiarE(ctx.ligacao, strings.media.ligacaoCopiada) }] : []),
    ...(legenda !== "" ? [{ label: strings.chat.copyText, onSelect: copiarE(legenda, strings.chat.textCopied) }] : []),
  ].map((item, i) => (i === 0 && antes.length > 0 ? { ...item, separatorBefore: true } : item))
  const doAutor: MenuItem[] = [
    ...(ctx.onEditar ? [{ label: strings.social.edit, onSelect: ctx.onEditar }] : []),
    ...(ctx.onApagar ? [{ label: strings.social.deletePost, destructive: true, onSelect: ctx.onApagar }] : []),
  ].map((item, i) => (i === 0 && antes.length + copias.length > 0 ? { ...item, separatorBefore: true } : item))
  return [...antes, ...copias, ...doAutor]
}
