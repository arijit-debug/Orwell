// @vitest-environment jsdom
import { describe, expect, it, vi } from "vitest"
import type { ChatMessage } from "../types.js"
import { strings } from "../strings.js"
import { itensDoMenuDaPublicacao } from "./menuDaPublicacao.js"

const post = (caption: string): ChatMessage => ({ channel: "!f:x", seq: 1, sender: "@ana:x", payload: { t: "post", id: "p1", caption, postedAt: 1 } }) as unknown as ChatMessage
const base = { ligacao: "https://x/app/m#/publicacao/%40ana%3Ax/p1", copiar: vi.fn(async () => {}), avisar: vi.fn() }
const rotulos = (itens: { label: string; separatorBefore?: boolean; destructive?: boolean }[]) =>
  itens.map((i) => `${i.separatorBefore ? "‖ " : ""}${i.label}${i.destructive ? " (red)" : ""}`)

describe("the post menu, one list for profile, feed and feed room (1.4.16, F16)", () => {
  it("own post with text: Copy link, Copy text ‖ Edit, Delete post in red", () => {
    expect(rotulos(itensDoMenuDaPublicacao(post("olá"), { ...base, onEditar: () => {}, onApagar: () => {} }))).toEqual([
      strings.social.copyLink,
      strings.chat.copyText,
      `‖ ${strings.social.edit}`,
      `${strings.social.deletePost} (red)`,
    ])
  })

  it("someone else's post without text: only Copy link", () => {
    expect(rotulos(itensDoMenuDaPublicacao(post(""), base))).toEqual([strings.social.copyLink])
  })

  it("a feed room: the staff entries first; delete only with the permission the host gives", () => {
    const antes = [{ label: "Fixar", onSelect: () => {} }]
    expect(rotulos(itensDoMenuDaPublicacao(post("olá"), { ...base, antes, onApagar: () => {} }))).toEqual([
      "Fixar",
      `‖ ${strings.social.copyLink}`,
      strings.chat.copyText,
      `‖ ${strings.social.deletePost} (red)`,
    ])
    expect(rotulos(itensDoMenuDaPublicacao(post("olá"), { ...base, antes }))).not.toContain(`‖ ${strings.social.deletePost} (red)`)
  })

  it("Copy link writes the link and says it was copied", async () => {
    const copiar = vi.fn(async () => {})
    const avisar = vi.fn()
    itensDoMenuDaPublicacao(post(""), { ...base, copiar, avisar })[0]!.onSelect()
    await vi.waitFor(() => expect(avisar).toHaveBeenCalledWith(strings.media.ligacaoCopiada))
    expect(copiar).toHaveBeenCalledWith(base.ligacao)
  })
})
