import { act, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { vi } from "vitest"
import type { FichaDoCanal, StoredChatMessage } from "@enclave/client-core"
import type { EnclaveBridge } from "../bridge.js"
import { App } from "../App.js"
import { strings } from "../strings.js"

/**
 * One community open on its text room, connected, through the whole `App`
 * (1.4.16). For tests of the conversation screen and its writing box that need
 * the real wiring (`ChatScreen` and the composer around it), with a small
 * bridge: one channel, two people, three lines.
 */

export const EU = "@eu:casa.pt"
export const ANA = "@ana:casa.pt"
export const LAGAR = "!lagar:casa.pt"
const QUANDO = 1_700_000_000_000

export const HISTORICO_DE_TESTE: StoredChatMessage[] = [
  { seq: 1, sender: EU, at: QUANDO, payload: { t: "message", id: "m1", sentAt: QUANDO, body: "primeira minha" } },
  { seq: 2, sender: EU, at: QUANDO + 1000, payload: { t: "message", id: "m2", sentAt: QUANDO + 1000, body: "a minha última" } },
  { seq: 3, sender: ANA, at: QUANDO + 2000, payload: { t: "message", id: "m3", sentAt: QUANDO + 2000, body: "da Ana" } },
] as unknown as StoredChatMessage[]

export interface OpcoesDaConversa {
  /** `channels.editMessage`; absent: a host that cannot edit. */
  editMessage?: unknown
  /** `channels.send`. */
  send?: unknown
  /** `social.linkPreview`; by default it refuses. */
  linkPreview?: unknown
  /** `channels.permissoes`, e.g. a read-only room. */
  permissoes?: unknown
  /** The common room of the server (`session.commonRoom`). */
  comum?: string
  /** `session.contaNova`: the first-days window of this account. */
  contaNova?: { ate24h: number; ate72h: number; intervaloAte24hS: number; intervaloAte72hS: number }
  /** Gets the bridge's status handler, to emit session statuses from a test. */
  estado?: { current: ((status: unknown) => void) | null }
  /** More bridge, merged on top, per section. */
  extra?: Partial<Record<keyof EnclaveBridge, Record<string, unknown>>>
}

export function ponteDaConversa(ligar: { current: ((estado: unknown) => void) | null }, opcoes: OpcoesDaConversa = {}): EnclaveBridge {
  const fichas: Record<string, FichaDoCanal> = { [LAGAR]: { tipo: "sala" } as FichaDoCanal }
  const extra = opcoes.extra ?? {}
  return {
    ...extra,
    vault: {
      status: async () => ({ exists: true, supportsOsProtection: true }),
      unlock: async () => ({ ok: true }),
      create: async () => ({ ok: true }),
      lock: async () => ({ ok: true }),
      destroy: async () => ({ ok: true }),
    },
    identity: {
      load: async () => ({ address: EU, accountId: "eu" }),
      create: async () => ({ address: EU, accountId: "eu" }),
    },
    session: {
      connect: async () => ({ ok: true }),
      capabilities: async () => ["mls", "presence"],
      setVisible: async () => ({ ok: true }),
      ...(opcoes.comum ? { commonRoom: async () => opcoes.comum ?? null } : {}),
      ...(opcoes.contaNova ? { contaNova: async () => opcoes.contaNova ?? null } : {}),
      ...extra.session,
    },
    channels: {
      fichas: () => fichas,
      list: async () => [LAGAR],
      create: async () => ({ ok: true }),
      invite: async () => ({ ok: true }),
      channelInvites: async () => [],
      acceptChannelInvite: async () => ({ ok: true }),
      declineChannelInvite: async () => ({ ok: true }),
      send: opcoes.send ?? (async () => ({ ok: true })),
      typing: async () => ({ ok: true }),
      buzz: async () => ({ ok: true }),
      members: async () => [EU, ANA],
      history: async () => HISTORICO_DE_TESTE,
      forget: async () => ({ ok: true }),
      safetyNumber: async () => null,
      rooms: () => [{ room: "", name: "geral", category: "", kind: "text", position: 0 }],
      meta: () => null,
      ...(opcoes.editMessage ? { editMessage: opcoes.editMessage } : {}),
      ...(opcoes.permissoes ? { permissoes: opcoes.permissoes } : {}),
      ...extra.channels,
    },
    invites: {
      create: async () => "enclave://join/x/y#z",
      redeem: async () => ({ ok: true }),
      list: async () => [],
      revoke: async () => ({ ok: true }),
    },
    social: {
      post: async () => ({ ok: true }),
      acceptFollower: async () => ({ ok: true }),
      acceptFriend: async () => ({ ok: true }),
      declineFriend: async () => ({ ok: true }),
      unfriend: async () => ({ ok: true }),
      repairInvite: async () => ({ invited: true }),
      deadWelcomes: async () => [],
      feedChannel: async () => null,
      linkPreview:
        opcoes.linkPreview ??
        (async () => {
          throw new Error("no")
        }),
      ...extra.social,
    },
    profile: {
      get: async () => ({ displayName: "Eu", donations: [] }),
      set: async () => ({ ok: true }),
      // Ana has a name, so a test can find her by it (`/kick Ana`).
      directory: async () => ({
        [ANA]: { at: QUANDO, payload: { t: "profile", displayName: "Ana", donations: [], updatedAt: QUANDO } },
      }),
    },
    notifications: { list: async () => [], save: async () => ({ ok: true }) },
    on: {
      message: () => () => {},
      epoch: () => () => {},
      status: (handler: (status: unknown) => void) => {
        if (opcoes.estado) opcoes.estado.current = handler
        return () => {}
      },
      connection: (handler: (estado: unknown) => void) => {
        ligar.current = handler
        return () => {}
      },
      channels: () => () => {},
      presence: () => () => {},
      typing: () => () => {},
      buzz: () => () => {},
      callActivity: () => () => {},
    },
    call: { on: () => () => {}, setMuted: () => {} },
  } as unknown as EnclaveBridge
}

/** The text box of the open conversation. */
export const caixaDaConversa = (): HTMLTextAreaElement => document.querySelector<HTMLTextAreaElement>(".chat-composer textarea")!

/** Renders the app with this bridge, opens the community, connects, and waits for its lines. */
export async function abrirConversa(opcoes: OpcoesDaConversa = {}): Promise<{ bridge: EnclaveBridge }> {
  Element.prototype.scrollIntoView = vi.fn()
  const ligar: { current: ((estado: unknown) => void) | null } = { current: null }
  const user = userEvent.setup()
  const bridge = ponteDaConversa(ligar, opcoes)
  render(<App bridge={bridge} />)
  await screen.findByRole("button", { name: strings.rail.chat })
  await user.click(screen.getByRole("button", { name: strings.rail.chat }))
  await act(async () => {
    ligar.current?.({ state: "online" })
    await Promise.resolve()
  })
  await screen.findByText("da Ana", undefined, { timeout: 20_000 })
  return { bridge }
}
