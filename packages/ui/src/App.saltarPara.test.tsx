import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { ChannelRoom, EnclaveBridge } from "./bridge.js"
import { App } from "./App.js"
import { APRESENTADOS_KEY } from "./hooks/usePrefs.js"
import { desligarEstadoDaConta } from "./lib/estadoDaConta.js"
import { strings } from "./strings.js"
import { moradaDeTeste } from "../testes/moradas.js"

/**
 * Mod+K, "Go to" (P4.3, 1.4.16), in the shell: it opens from the text box,
 * it jumps to a room of another community, and it stays shut at the gate and
 * over another dialog.
 */

const EU = "@eu:casa.pt"
const MURAL_EU = moradaDeTeste("mural eu", "casa.pt")
const LAGAR = moradaDeTeste("lagar", "casa.pt")
const HORTA = moradaDeTeste("horta", "casa.pt")

const sala = (room: string, name: string): ChannelRoom => ({ room, name, category: "", kind: "text", position: room === "" ? -1 : 1 })
const SALAS: Record<string, ChannelRoom[]> = {
  [LAGAR]: [sala("", "Geral")],
  [HORTA]: [sala("", "Geral"), sala("obras", "Obras")],
}
const NOMES: Record<string, string> = { [LAGAR]: "Lagar", [HORTA]: "Horta" }

let onConnection: ((payload: unknown) => void) | null = null

function ponte({ existe = true }: { existe?: boolean } = {}): EnclaveBridge {
  return {
    vault: {
      status: async () => ({ exists: existe, supportsOsProtection: true }),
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
      commonRoom: async () => null,
    },
    channels: {
      list: async () => [LAGAR, HORTA],
      create: async () => ({ ok: true }),
      invite: async () => ({ ok: true }),
      channelInvites: async () => [],
      acceptChannelInvite: vi.fn(async () => ({ ok: true })),
      declineChannelInvite: vi.fn(async () => ({ ok: true })),
      send: vi.fn(async () => ({ ok: true })),
      typing: async () => ({ ok: true }),
      buzz: async () => ({ ok: true }),
      members: async () => [EU],
      history: async () => [],
      forget: async () => ({ ok: true }),
      safetyNumber: async () => null,
      meta: (channel: string) => (NOMES[channel] ? { name: NOMES[channel] } : null),
      rooms: (channel: string) => SALAS[channel] ?? [],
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

beforeEach(() => {
  localStorage.clear()
  localStorage.setItem(APRESENTADOS_KEY, JSON.stringify([LAGAR, HORTA]))
})
afterEach(() => {
  cleanup()
  desligarEstadoDaConta()
  document.querySelectorAll("[data-teste-dialogo]").forEach((no) => no.remove())
})

async function abrirApp(bridge: EnclaveBridge = ponte()): Promise<ReturnType<typeof userEvent.setup>> {
  const user = userEvent.setup()
  render(<App bridge={bridge} />)
  await screen.findByRole("button", { name: strings.rail.chat })
  await act(async () => {
    onConnection?.({ state: "online" })
    await Promise.resolve()
  })
  await vi.waitFor(() => expect(document.querySelector(".sidebar .channel-row.current")).not.toBeNull())
  return user
}

const linhaActual = (): string => document.querySelector(".sidebar .channel-row.current .channel-name")?.textContent ?? ""

describe("Mod+K, go to (1.4.16)", () => {
  it("Mod+K opens it with the focus in the text box", async () => {
    const user = await abrirApp()
    const caixa = await vi.waitFor(() => {
      const no = document.querySelector<HTMLTextAreaElement>(".chat-composer .composer-line textarea")
      if (!no) throw new Error("no text box yet")
      return no
    })
    caixa.focus()
    await user.keyboard("{Control>}k{/Control}")
    expect(screen.getByRole("dialog", { name: strings.saltar.titulo })).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByRole("combobox", { name: strings.saltar.campo }))
    // The key did not reach the text box.
    expect(caixa.value).toBe("")
  })

  it("choosing a room of another community opens that community and that room", async () => {
    const user = await abrirApp()
    const antes = linhaActual()
    const outra = antes.includes("Horta") ? "Lagar" : "Horta"
    expect(outra).toBe("Horta")
    await user.keyboard("{Meta>}k{/Meta}")
    await user.type(screen.getByRole("combobox"), "obr")
    await user.keyboard("{Enter}")
    expect(screen.queryByRole("dialog", { name: strings.saltar.titulo })).toBeNull()
    await vi.waitFor(() => expect(linhaActual()).toContain("Horta"))
    await vi.waitFor(() => expect(document.querySelector(".room-row.current .room-name")?.textContent).toBe("Obras"))
  })

  it("it does not open at the gate", async () => {
    const user = userEvent.setup()
    render(<App bridge={ponte({ existe: false })} />)
    await screen.findByRole("button", { name: strings.entrada.criarConta })
    await user.keyboard("{Control>}k{/Control}")
    expect(screen.queryByRole("dialog", { name: strings.saltar.titulo })).toBeNull()
  })

  it("it does not open over another dialog", async () => {
    const user = await abrirApp()
    const outro = document.createElement("div")
    outro.setAttribute("role", "dialog")
    outro.setAttribute("aria-modal", "true")
    outro.dataset.testeDialogo = ""
    document.body.append(outro)
    await user.keyboard("{Control>}k{/Control}")
    expect(screen.queryByRole("dialog", { name: strings.saltar.titulo })).toBeNull()
    outro.remove()
    await user.keyboard("{Control>}k{/Control}")
    await user.type(screen.getByRole("combobox"), "x")
    // Mod+K again, with Go to already open, does not stack a second one.
    await user.keyboard("{Control>}k{/Control}")
    expect(screen.getAllByRole("dialog", { name: strings.saltar.titulo })).toHaveLength(1)
    expect((screen.getByRole("combobox") as HTMLInputElement).value).toBe("x")
  })

  it("the typed text never leaves the device", async () => {
    const bridge = ponte()
    const user = await abrirApp(bridge)
    await user.keyboard("{Control>}k{/Control}")
    await user.type(screen.getByRole("combobox"), "obr")
    await user.keyboard("{Enter}")
    expect(JSON.stringify((bridge.channels.send as ReturnType<typeof vi.fn>).mock.calls)).not.toContain("obr")
  })
})
