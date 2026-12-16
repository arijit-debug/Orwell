import { useEffect, useId, useRef, useState } from "react"
import type { RichDoc } from "@enclave/protocol"
import { LinhaDoEstado } from "../../components/LinhaDoEstado.js"
import type { ConnectionState, Profile } from "../../bridge.js"
import type { ChatMessage } from "../../types.js"
import { Button } from "../../components/Button.js"
import { ConnectionBanner } from "../../components/ConnectionBanner.js"
import { Modal } from "../../components/Modal.js"
import { formatStamp, nomeEmFalta, serverOf } from "../../lib/format.js"
import { copiarTexto } from "../../lib/copiar.js"
import { ligacaoDaPublicacao } from "../../lib/ligacaoDaPublicacao.js"
import { itensDoMenuDaPublicacao } from "../../lib/menuDaPublicacao.js"
import { ContextMenu } from "../overlays/ContextMenu.js"
import { pontoDoMenu } from "../social/CartaoDaPublicacao.js"
import { strings, traduzirErro } from "../../strings.js"
import { useBridge } from "../../App.js"
import { useToast } from "../../components/Toast.js"
import { useConfirmar } from "../../hooks/useConfirmar.js"
import { PostDetail } from "../social/PostDetail.js"
import { ProfileBody } from "./ProfileBody.js"
import { NomeDePessoa } from "../../components/NomeDePessoa.js"

/**
 * Your own profile, rendered from the same pieces that show anyone else's.
 *
 * Built this way on purpose: "as others see it" then holds by construction rather
 * than by remembering to keep two screens in step. Since the profile of others exists,
 * this stopped being an intention and became a fact, it is the same `ProfileBody`
 * that draws both.
 *
 * What this screen has and the other cannot have is editing, and it comes in through
 * a slot: the button goes from here into the body. Another person's profile passes
 * no slot.
 */
export function ProfileScreen({
  profile,
  address,
  posts,
  messages,
  directory,
  nameFor,
  onCompose,
  onEdit,
  connection,
  connectionDetail,
  amigos,
  onGuardarSobre,
  publicacaoInicial,
}: {
  profile: Profile
  address: string | null
  posts: ChatMessage[]
  /**
   * The entire thread, so an open publication can bring the thumbs and the comments.
   * It is not the same as `posts`: those are publications, and a vote or a comment are
   * separate messages that point to them.
   */
  messages: ChatMessage[]
  directory: Map<string, Profile>
  nameFor: (sender: string) => string
  onCompose: () => void
  onEdit: () => void
  connection: ConnectionState
  connectionDetail: string | null
  /** How many friends, for "N posts · N friends". Absent: not shown. */
  amigos?: number | undefined
  /** Save the About page (12/2026). Absent: no "Edit About". */
  onGuardarSobre?: ((doc: RichDoc | null) => Promise<void>) | undefined
  /** A post link to one of this account's posts (1.4.16, F16): its sheet opens, once per link opened. */
  publicacaoInicial?: { id: string; pedido: number } | undefined
}): React.JSX.Element {
  const [open, setOpen] = useState<ChatMessage | null>(null)
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null)
  // A menu belongs to the post it opened on: another post, or none, closes it.
  useEffect(() => setMenu(null), [open])
  const pedidoAberto = useRef(0)
  useEffect(() => {
    if (publicacaoInicial === undefined || publicacaoInicial.pedido === pedidoAberto.current) return
    const alvo = posts.find((post) => post.payload.id === publicacaoInicial.id)
    if (!alvo) return
    pedidoAberto.current = publicacaoInicial.pedido
    setOpen(alvo)
  }, [publicacaoInicial, posts])
  const heading = useId()
  const bridge = useBridge()
  const toast = useToast()
  const confirmar = useConfirmar()

  /** The Posts tab holds this account's own posts (1.4.14): the same delete as the feed's post menu. */
  const deletePost = (post: ChatMessage): void => {
    const target = post.payload.id
    if (!target) return
    void confirmar({ titulo: strings.social.deleteTitle, corpo: strings.social.deleteConfirm, verbo: strings.social.deleteAction, destructive: true })
      .then(async (yes) => {
        if (!yes) return
        await bridge.social.remove(target)
        setOpen(null)
        toast(strings.social.deleted)
      })
      .catch((error: Error) => toast(traduzirErro(error), "error"))
  }

  return (
    <main className="main">
      <ConnectionBanner state={connection} detail={connectionDetail} />
      <header className="topbar">
        <h1>
          <NomeDePessoa nome={profile.displayName || nomeEmFalta(address ?? undefined)} endereco={address} />
        </h1>
      </header>

      <div className="profile-scroll">
        <ProfileBody
          profile={profile}
          address={address}
          posts={posts}
          onOpenPost={setOpen}
          labels={{
            posts: strings.profile.postsListLabel,
          }}
          empty={{
            title: strings.profile.emptyTitle,
            body: strings.profile.emptyBody,
            action: { label: strings.profile.newPost, onClick: onCompose },
          }}
          action={
            <Button variant="ghost" onClick={onEdit}>
              {strings.profile.editProfile}
            </Button>
          }
          amigos={amigos}
          onGuardarSobre={onGuardarSobre}
        />
      </div>

      <LinhaDoEstado connection={connection} />

      {open && (
        <Modal className="sheet narrow" labelledBy={heading} onClose={() => setOpen(null)}>
          <header className="sheet-header">
            {/* The time here and the title just below, inside the body: repeating it in
                both places gave two headings with the same name, which reads poorly
                and sounds worse. */}
            <h2 id={heading}>{formatStamp(open.payload.postedAt)}</h2>
            {/* The "…" of a post (1.4.16, F16), as in the feed: no red button in the header. */}
            <button
              type="button"
              className="post-more"
              aria-haspopup="menu"
              title={strings.social.postMenu}
              aria-label={strings.social.postMenu}
              onClick={(event) => setMenu(pontoDoMenu(event))}
            >
              …
            </button>
            <Button variant="ghost" onClick={() => setOpen(null)}>
              {strings.common.close}
            </Button>
          </header>
          <div className="sheet-body">
            <PostDetail post={open} messages={messages} me={address} directory={directory} nameFor={nameFor} />
          </div>
          {menu && (
            <ContextMenu
              at={menu}
              onClose={() => setMenu(null)}
              items={itensDoMenuDaPublicacao(open, {
                ligacao: address !== null && open.payload.id ? ligacaoDaPublicacao(serverOf(address), address, { autor: open.sender, id: open.payload.id }) : null,
                copiar: copiarTexto,
                avisar: toast,
                ...(open.sender === address ? { onApagar: () => deletePost(open) } : {}),
              })}
            />
          )}
        </Modal>
      )}
    </main>
  )
}
