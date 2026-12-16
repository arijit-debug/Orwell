import { friendLink } from "@enclave/client-core"
import { CAMINHO_DA_MENSAGEM } from "./ligacaoDaMensagem.js"

/**
 * The link to a post of a personal feed (1.4.16, F16): "Copy link" in the post menu.
 *
 *   https://<server>/app/m#/publicacao/<author address>/<post id>
 *
 * The same path as a message link (`ligacaoDaMensagem.ts`), so nothing new has to be served,
 * and the same rule: everything that names the post lives in the FRAGMENT, which the browser
 * never sends. The link carries no content. It opens the post only for an account that already
 * has it on its device (a friend of the author); for any other it says so (Error 915). The
 * server learns nothing new.
 *
 * A post of a community feed room is a message of that room: its link is a message link.
 */
export const PREFIXO_DA_PUBLICACAO = "#/publicacao/"

export interface AlvoDaPublicacao {
  autor: string
  id: string
}

/** The link, built on the server of this account. `endereco` only picks the scheme and host. */
export function ligacaoDaPublicacao(servidor: string, endereco: string, alvo: AlvoDaPublicacao): string {
  const longa = friendLink(servidor, endereco)
  const origem = longa.slice(0, longa.indexOf("/", longa.indexOf("://") + 3))
  return `${origem}${CAMINHO_DA_MENSAGEM}${PREFIXO_DA_PUBLICACAO}${encodeURIComponent(alvo.autor)}/${encodeURIComponent(alvo.id)}`
}

/** Read the fragment (`location.hash`) of a post link. `null` if it is not one, or is malformed. */
export function lerLigacaoDaPublicacao(fragmento: string): AlvoDaPublicacao | null {
  if (fragmento.length > 2048 || !fragmento.startsWith(PREFIXO_DA_PUBLICACAO)) return null
  const partes = fragmento.slice(PREFIXO_DA_PUBLICACAO.length).split("/")
  if (partes.length !== 2) return null
  try {
    const [autor, id] = partes.map(decodeURIComponent) as [string, string]
    if (!autor.startsWith("@") || id === "") return null
    return { autor, id }
  } catch {
    return null
  }
}

/** Where a post link goes on this account: its own profile, the author's page, or Error 915. */
export type DestinoDaPublicacao = { tipo: "propria" } | { tipo: "pessoa" } | { tipo: "sem-acesso" }

/**
 * `temNoAparelho`: the post is among the posts this device holds (the feed it reads). Only those
 * open: the link is never a way to ask anyone for a post.
 */
export function destinoDaPublicacao(alvo: AlvoDaPublicacao, eu: string | null, temNoAparelho: (alvo: AlvoDaPublicacao) => boolean): DestinoDaPublicacao {
  if (!temNoAparelho(alvo)) return { tipo: "sem-acesso" }
  return alvo.autor === eu ? { tipo: "propria" } : { tipo: "pessoa" }
}
