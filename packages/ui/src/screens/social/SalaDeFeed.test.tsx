import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import type { EnclaveBridge } from "../../bridge.js"
import type { ChatMessage } from "../../types.js"
import { BridgeContext } from "../../App.js"
import { ToastProvider } from "../../components/Toast.js"
import { ConfirmarProvider } from "../../hooks/useConfirmar.js"
import { strings } from "../../strings.js"
import { chaveDaVista } from "../../lib/vistaDoFeed.js"
import { SalaDeFeed } from "./SalaDeFeed.js"
import { ligacaoDaMensagem } from "../../lib/ligacaoDaMensagem.js"

afterEach(cleanup)
beforeEach(() => localStorage.setItem(chaveDaVista("@me:s"), "lista"))

const CANAL = "!comunidade:s"
const postNaSala = vi.fn().mockResolvedValue("novo")
const accaoNaSalaDeFeed = vi.fn().mockResolvedValue(undefined)
const deletePostInRoom = vi.fn().mockResolvedValue(undefined)
const bridge = {
  social: { react: vi.fn().mockResolvedValue({ ok: true }), comment: vi.fn().mockResolvedValue({ ok: true }), removeComment: vi.fn() },
  channels: { postNaSala, accaoNaSalaDeFeed, deletePostInRoom },
} as unknown as EnclaveBridge

let seq = 0
const post = (id: string, room: string, caption: string, min: number): ChatMessage => ({
  channel: CANAL,
  seq: ++seq,
  sender: "@ana:s",
  payload: { t: "post", id, room, caption, postedAt: Date.now() - min * 60_000 },
})
const accao = (quem: string, alvo: string, extra: Record<string, unknown>): ChatMessage => ({
  channel: CANAL,
  seq: ++seq,
  sender: quem,
  payload: { t: "post.reaction", id: `a${seq}`, target: alvo, emoji: "", at: seq, ...extra } as ChatMessage["payload"],
})

const pode = (quem: string, poder: "fixar" | "moderar"): boolean => quem === "@mod:s" || (poder === "fixar" && quem === "@me:s-staff")

function montar(messages: ChatMessage[], me = "@me:s", publica = false): void {
  render(
    <BridgeContext.Provider value={bridge}>
      <ToastProvider>
        <ConfirmarProvider>
          <SalaDeFeed channel={CANAL} room="mural" nome="Mural" messages={messages} me={me} nameFor={(s) => s} directory={new Map()} pode={pode} podePublicar publica={publica} />
        </ConfirmarProvider>
      </ToastProvider>
    </BridgeContext.Provider>,
  )
}

const titulos = (): string[] => [...document.querySelectorAll("article.card.post .post-caption")].map((p) => p.textContent ?? "")

describe("SalaDeFeed: the feed views with a community room as their source", () => {
  it("shows only this room's posts, a pin from staff on top", () => {
    montar([post("a", "mural", "Primeira", 30), post("b", "mural", "Segunda", 20), post("x", "geral", "Noutra sala", 10), accao("@mod:s", "a", { pin: { pinned: true } })])
    expect(titulos()).toEqual(["Primeira", "Segunda"])
  })

  it("fails closed: a member's pin or hide changes nothing", () => {
    montar([post("a", "mural", "Primeira", 30), post("b", "mural", "Segunda", 20), accao("@ana:s", "a", { pin: { pinned: true } }), accao("@ana:s", "b", { mod: { action: "hide" } })])
    expect(titulos()).toEqual(["Segunda", "Primeira"])
  })

  it("a post hidden by staff leaves the room for members", () => {
    montar([post("a", "mural", "Primeira", 30), post("b", "mural", "Segunda", 20), accao("@mod:s", "b", { mod: { action: "hide" } })])
    expect(titulos()).toEqual(["Primeira"])
  })

  it("locked comments: the conversation has no box to write in", () => {
    localStorage.setItem(chaveDaVista("@me:s"), "foco")
    montar([post("a", "mural", "Primeira", 30), accao("@mod:s", "a", { mod: { action: "lock-comments" } })])
    const conversa = screen.getByRole("complementary")
    expect(within(conversa).queryByRole("textbox")).toBeNull()
    expect(within(conversa).getByText(strings.feed.quemVeSala)).toBeTruthy()
  })

  it("a post is published into the room", async () => {
    montar([])
    const caixa = screen.getByRole("textbox", { name: strings.feed.escreverNaSala("Mural") })
    for (const letra of "Olá") fireEvent(caixa, new InputEvent("beforeinput", { inputType: "insertText", data: letra, bubbles: true, cancelable: true }))
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: strings.social.publish }))
      await Promise.resolve()
    })
    expect(postNaSala).toHaveBeenCalledWith(CANAL, "mural", "Olá", [], {})
  })

  it("staff sees Pin, Hide and Lock in the post menu; a member only Copy", async () => {
    montar([post("a", "mural", "Primeira", 30)], "@mod:s")
    fireEvent.click(screen.getByRole("button", { name: strings.social.postMenu }))
    fireEvent.click(screen.getByRole("menuitem", { name: strings.feed.fixar }))
    expect(accaoNaSalaDeFeed).toHaveBeenCalledWith(CANAL, "mural", "a", { pin: { pinned: true } })
    cleanup()
    montar([post("a", "mural", "Primeira", 30)], "@me:s")
    fireEvent.click(screen.getByRole("button", { name: strings.social.postMenu }))
    expect(screen.queryByRole("menuitem", { name: strings.feed.fixar })).toBeNull()
    expect(screen.queryByRole("menuitem", { name: strings.feed.esconder })).toBeNull()
    expect(screen.getByRole("menuitem", { name: strings.chat.copyText })).toBeTruthy()
  })
})

describe("SalaDeFeed: the default view (1.4.13)", () => {
  it("opens in Grid when this account never chose a view", () => {
    localStorage.removeItem(chaveDaVista("@me:s"))
    montar([post("a", "mural", "Primeira", 30), post("b", "mural", "Segunda", 20)])
    expect(screen.getByRole("radio", { name: strings.feed.grelha }).getAttribute("aria-checked")).toBe("true")
    expect(screen.getByRole("list", { name: strings.feed.grelha })).toBeTruthy()
  })

  it("a stored choice still wins over the Grid default", () => {
    localStorage.setItem(chaveDaVista("@me:s"), "foco")
    montar([post("a", "mural", "Primeira", 30), post("b", "mural", "Segunda", 20)])
    expect(screen.getByRole("radio", { name: strings.feed.foco }).getAttribute("aria-checked")).toBe("true")
  })
})

/**
 * Deleting a post (1.4.14): "Delete post" in the post menu for its author and
 * for whoever moderates the room, a confirmation built into the page, and a
 * redact judged by every receiver. In every view, and in the official room.
 */
describe("SalaDeFeed: deleting a post", () => {
  const tombstone = (quem: string, alvo: string): ChatMessage => ({
    channel: CANAL,
    seq: ++seq,
    sender: quem,
    payload: { t: "redact", id: `r${seq}`, target: alvo, redactedAt: seq } as ChatMessage["payload"],
  })
  const postBy = (sender: string, id: string, caption: string): ChatMessage => ({ ...post(id, "mural", caption, 10), sender })

  for (const vista of ["lista", "foco", "grelha"] as const) {
    it(`the author deletes their post from the ${vista} view, after the confirmation in the page`, async () => {
      deletePostInRoom.mockClear()
      localStorage.setItem(chaveDaVista("@me:s"), vista)
      montar([postBy("@me:s", "minha", "Minha")])
      fireEvent.click(screen.getAllByRole("button", { name: strings.social.postMenu })[0]!)
      fireEvent.click(screen.getByRole("menuitem", { name: strings.social.deletePost }))
      const question = await screen.findByRole("alertdialog")
      expect(within(question).getByText(strings.social.deleteTitle)).toBeTruthy()
      expect(within(question).getByText(strings.social.deleteConfirm)).toBeTruthy()
      expect(within(question).getByRole("button", { name: strings.confirmar.cancelar })).toBeTruthy()
      await act(async () => {
        fireEvent.click(within(question).getByRole("button", { name: strings.social.deleteAction }))
        await Promise.resolve()
      })
      expect(deletePostInRoom).toHaveBeenCalledWith(CANAL, "mural", "minha")
    })
  }

  it("Cancel deletes nothing", async () => {
    deletePostInRoom.mockClear()
    montar([postBy("@me:s", "minha", "Minha")])
    fireEvent.click(screen.getByRole("button", { name: strings.social.postMenu }))
    fireEvent.click(screen.getByRole("menuitem", { name: strings.social.deletePost }))
    const question = await screen.findByRole("alertdialog")
    await act(async () => {
      fireEvent.click(within(question).getByRole("button", { name: strings.confirmar.cancelar }))
      await Promise.resolve()
    })
    expect(deletePostInRoom).not.toHaveBeenCalled()
  })

  it("a moderator sees Delete post on someone else's post, even one with no caption; a member does not", () => {
    const noCaption = postBy("@ana:s", "foto", "")
    montar([noCaption], "@mod:s")
    fireEvent.click(screen.getByRole("button", { name: strings.social.postMenu }))
    expect(screen.getByRole("menuitem", { name: strings.social.deletePost })).toBeTruthy()
    cleanup()
    montar([postBy("@ana:s", "dela", "Dela")], "@me:s")
    fireEvent.click(screen.getByRole("button", { name: strings.social.postMenu }))
    expect(screen.queryByRole("menuitem", { name: strings.social.deletePost })).toBeNull()
  })

  it("in the official room too: the author and the room's moderators", () => {
    montar([postBy("@ana:s", "dela", "Dela")], "@mod:s", true)
    fireEvent.click(screen.getByRole("button", { name: strings.social.postMenu }))
    expect(screen.getByRole("menuitem", { name: strings.social.deletePost })).toBeTruthy()
  })

  it("a deleted post leaves every view: its author's tombstone, or a moderator's; a member's forged one changes nothing", () => {
    montar([postBy("@ana:s", "a", "Primeira"), postBy("@bea:s", "b", "Segunda"), postBy("@cid:s", "c", "Terceira"), tombstone("@ana:s", "a"), tombstone("@mod:s", "b"), tombstone("@me:s", "c")])
    expect(titulos()).toEqual(["Terceira"])
  })
})

describe("SalaDeFeed: Copy link (1.4.16, F16)", () => {
  it("a room post is a message of the room: Copy link copies its message link, first in the menu", async () => {
    // The desktop's clipboard path (`lib/copiar.ts`): jsdom has no `navigator.clipboard` here.
    const writeText = vi.fn(async (_texto: string) => {})
    ;(globalThis as { enclaveHost?: unknown }).enclaveHost = { clipboard: { write: writeText } }
    montar([post("a", "mural", "Primeira", 30)], "@me:s")
    fireEvent.click(screen.getByRole("button", { name: strings.social.postMenu }))
    expect(screen.getAllByRole("menuitem").map((item) => item.textContent)).toEqual([strings.social.copyLink, strings.chat.copyText])
    await act(async () => {
      fireEvent.click(screen.getByRole("menuitem", { name: strings.social.copyLink }))
    })
    expect(writeText).toHaveBeenCalledWith(ligacaoDaMensagem("s", "@me:s", { channel: CANAL, room: "mural", id: "a" }))
    delete (globalThis as { enclaveHost?: unknown }).enclaveHost
  })

  it("staff: its entries first, then Copy link and Copy text; Delete post in red with the permission", () => {
    montar([post("a", "mural", "Primeira", 30)], "@mod:s")
    fireEvent.click(screen.getByRole("button", { name: strings.social.postMenu }))
    const rotulos = screen.getAllByRole("menuitem").map((item) => item.textContent)
    expect(rotulos.slice(-3)).toEqual([strings.social.copyLink, strings.chat.copyText, strings.social.deletePost])
    expect(rotulos[0]).toBe(strings.feed.fixar)
  })
})

describe("SalaDeFeed: the title of a post (1.4.16, F20)", () => {
  it("the room composer has the same title field, and a title goes with the post", async () => {
    postNaSala.mockClear()
    montar([])
    const titulo = screen.getByRole("textbox", { name: strings.social.titlePlaceholder })
    expect((titulo as HTMLInputElement).maxLength).toBe(120)
    fireEvent.change(titulo, { target: { value: "  Feira de sábado  " } })
    const caixa = screen.getByRole("textbox", { name: strings.feed.escreverNaSala("Mural") })
    for (const letra of "Olá") fireEvent(caixa, new InputEvent("beforeinput", { inputType: "insertText", data: letra, bubbles: true, cancelable: true }))
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: strings.social.publish }))
      await Promise.resolve()
    })
    expect(postNaSala).toHaveBeenCalledWith(CANAL, "mural", "Olá", [], { title: "Feira de sábado" })
    // Published: the field is empty again.
    expect((titulo as HTMLInputElement).value).toBe("")
  })

  it("a room post with a title shows it; without one, no title at all", () => {
    const comTitulo = { ...post("a", "mural", "Corpo", 30), payload: { ...post("a", "mural", "Corpo", 30).payload, title: "Feira" } }
    montar([comTitulo, post("b", "mural", "Sem nome", 20)])
    expect([...document.querySelectorAll("h3.post-title")].map((h) => h.textContent)).toEqual(["Feira"])
  })
})

