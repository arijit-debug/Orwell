import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ConnectionState, EnclaveBridge } from "./bridge.js"
import { App } from "./App.js"
import { APRESENTADOS_KEY } from "./hooks/usePrefs.js"
import { strings } from "./strings.js"
import { moradaDeTeste } from "../testes/moradas.js"

const MURAL_EU = moradaDeTeste("mural eu", "casa.pt")

afterEach(cleanup)

const EU = "@eu:casa.pt"
const ANA = "@ana:casa.pt"
/** The public channel that THIS server announces. See `lib/oficial.ts`. */
const COMUM = "!orwell:casa.pt"
/** A normal channel, with rooms of the same names and layout. */
const LAGAR = "!lagar:casa.pt"

/**
 * The "Join us" room of the official community (1.4.13) shows the volunteer
 * roles page in place of the conversation, read-only, after the release notes
 * room. It is the room the founder creates with the "Join us" layout, or a text
 * room with that name, like the release notes room. Anywhere else, the same
 * name and layout are a normal room.
 */

let onConnection: ((payload: unknown) => void) | null = null

function ponte(): EnclaveBridge {
  onConnection = null
  return {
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
      capabilities: async () => ["mls"],
      setVisible: async () => ({ ok: true }),
      commonRoom: async () => COMUM,
    },
    channels: {
      list: async () => [COMUM, LAGAR],
      create: async () => ({ ok: true }),
      invite: async () => ({ ok: true }),
      channelInvites: async () => [],
      acceptChannelInvite: vi.fn(async () => ({ ok: true })),
      declineChannelInvite: vi.fn(async () => ({ ok: true })),
      send: async () => ({ ok: true }),
      typing: async () => ({ ok: true }),
      buzz: async () => ({ ok: true }),
      members: async () => [EU, ANA],
      history: async () => [],
      forget: async () => ({ ok: true }),
      safetyNumber: async () => null,
      rooms: () => [
        { room: "anuncios", name: "Release notes", category: "", kind: "text", position: 0 },
        { room: "forum-vagas", name: "Join us", category: "", kind: "text", position: 1, layout: "vagas" },
        { room: "forum-nome", name: "join-us", category: "", kind: "text", position: 2 },
        { room: "conversa", name: "conversa", category: "", kind: "text", position: 3 },
        { room: "voz", name: "Join us", category: "", kind: "voice", position: 4 },
      ],
    },
    invites: {
      create: async () => "enclave://join/x/y#z",
      redeem: async () => ({ ok: true }),
      list: async () => [],
      revoke: async () => ({ ok: true }),
    },
    social: {
      post: async () => ({ ok: true }),
      acceptFollower: vi.fn().mockResolvedValue({ ok: true }),
      acceptFriend: vi.fn().mockResolvedValue({ ok: true }),
      declineFriend: vi.fn().mockResolvedValue({ ok: true }),
      unfriend: vi.fn().mockResolvedValue({ ok: true }),
      repairInvite: async () => ({ invited: true }),
      deadWelcomes: async () => [],
      feedChannel: async () => MURAL_EU,
    },
    profile: {
      get: async () => ({ displayName: "Vera", donations: [] }),
      set: async () => ({ ok: true }),
      directory: async () => ({}),
    },
    notifications: { list: async () => [], save: async () => ({ ok: true }) },
    on: {
      message: () => () => {},
      epoch: () => () => {},
      status: () => () => {},
      connection: (handler: (payload: unknown) => void) => {
        onConnection = handler
        return () => {
          onConnection = null
        }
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

async function ligar(state: ConnectionState = "online"): Promise<void> {
  await act(async () => {
    onConnection?.({ state })
    await Promise.resolve()
  })
}

beforeEach(() => {
  localStorage.setItem(APRESENTADOS_KEY, JSON.stringify([COMUM]))
})

/** Open the app connected, the channel, and the room whose row matches (the nth match). */
async function abrir(canal: RegExp, sala: RegExp, n = 0): Promise<void> {
  const user = userEvent.setup()
  render(<App bridge={ponte()} />)
  await screen.findByRole("button", { name: strings.rail.chat })
  await ligar()
  await act(async () => {
    await Promise.resolve()
  })
  const linha = [...document.querySelectorAll(".channel-row")].find((row) => canal.test(row.textContent ?? ""))
  await user.click(linha?.querySelector("button") as HTMLElement)
  const daSala = [...document.querySelectorAll<HTMLElement>(".room-row")].filter((row) => sala.test(row.textContent ?? ""))[n]
  expect(daSala).toBeTruthy()
  await act(async () => {
    ;(daSala?.querySelector("button") ?? daSala)?.click()
    await Promise.resolve()
  })
}

const vista = (): HTMLElement | null => document.querySelector<HTMLElement>(".vagas")
const nomesDasSalas = (): string[] => [...document.querySelectorAll(".room-row")].map((row) => (row.textContent ?? "").trim())

describe('a sala "Join us" da comunidade oficial', () => {
  it("aparece na comunidade oficial, a seguir às release notes", async () => {
    await abrir(/orwell/i, /^\s*Join us/)
    const nomes = nomesDasSalas()
    const notas = nomes.findIndex((nome) => /^Release notes/.test(nome))
    const vagas = nomes.findIndex((nome) => /^Join us/.test(nome))
    expect(notas).toBeGreaterThanOrEqual(0)
    expect(vagas).toBe(notas + 1)
  })

  it("mostra as vagas no lugar da conversa: o herói e as 13 funções", async () => {
    await abrir(/orwell/i, /^\s*Join us/)
    expect(screen.getByRole("region", { name: strings.vagas.titulo })).toBe(vista())
    expect(document.querySelector(".timeline")).toBeNull()
    await waitFor(() => expect(vista()?.querySelectorAll("article")).toHaveLength(13))
    expect(vista()?.querySelector("h1")?.textContent).toBe("Build the internet we were promised")
  })

  it("só para ler: sem barra de escrita, com a razão no lugar dela", async () => {
    await abrir(/orwell/i, /^\s*Join us/)
    expect(document.querySelector(".chat-composer")).toBeNull()
    expect(screen.queryByRole("textbox")).toBeNull()
    expect(screen.getByText(strings.vagas.soLeitura)).toBeTruthy()
  })

  it("também pelo nome, sem o layout, como a sala das release notes", async () => {
    await abrir(/orwell/i, /^\s*join-us/)
    expect(vista()).not.toBeNull()
    expect(document.querySelector(".chat-composer")).toBeNull()
  })
})

describe("e em mais sítio nenhum", () => {
  it("noutra sala do canal oficial há conversa e barra de escrita", async () => {
    await abrir(/orwell/i, /conversa/)
    expect(vista()).toBeNull()
    expect(document.querySelector(".chat-composer")).not.toBeNull()
  })

  it("a mesma sala, com o mesmo nome e layout, noutro canal é conversa normal", async () => {
    await abrir(/lagar/i, /^\s*Join us/)
    expect(vista()).toBeNull()
    expect(document.querySelector(".chat-composer")).not.toBeNull()
  })
})
