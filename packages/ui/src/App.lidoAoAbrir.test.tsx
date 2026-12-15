import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { EnclaveBridge } from "./bridge.js"
import { App } from "./App.js"
import { desligarEstadoDaConta } from "./lib/estadoDaConta.js"
import { esquecerAvisosMostrados } from "./lib/avisosLidos.js"
import { registerSystemNoticeHost } from "./lib/notifications.js"
import { strings } from "./strings.js"
import { moradaDeTeste } from "../testes/moradas.js"

/**
 * Notifications read on open (1.4.14), in the shell. A mention in a
 * community that is not open rings the bell and shows a system notice. Opening that community
 * reads it, and the bell's entry and the system notice go with it. A read mark from another
 * device of the account does the same, with no protocol change: it is the `estado.lidas`
 * the account already syncs.
 */

const MURAL_EU = moradaDeTeste("mural eu", "casa.pt")
const EU = "@eu:casa.pt"
const ANA = "@ana:casa.pt"
const LAGAR = "!lagar:casa.pt"
const HORTA = "!horta:casa.pt"
let aoLidas: ((evento: { lidas: Record<string, number> }) => void) | null = null

beforeEach(() => {
  localStorage.clear()
  aoLidas = null
})
afterEach(() => {
  cleanup()
  desligarEstadoDaConta()
  registerSystemNoticeHost(null)
  esquecerAvisosMostrados()
})

function ponte(
  list: () => Promise<unknown[]>,
  emitRef?: { current: ((message: unknown) => void) | null },
  statusRef?: { current: ((status: unknown) => void) | null },
): EnclaveBridge {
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
    },
    channels: {
      list: async () => [LAGAR, HORTA],
      create: async () => ({ ok: true }),
      invite: async () => ({ ok: true }),
      channelInvites: async () => [],
      acceptChannelInvite: vi.fn(async () => ({ ok: true })),
      declineChannelInvite: vi.fn(async () => ({ ok: true })),
      send: async () => ({ ok: true }),
      typing: async () => ({ ok: true }),
      buzz: async () => ({ ok: true }),
      members: async () => [EU],
      history: async () => [],
      forget: async () => ({ ok: true }),
      safetyNumber: async () => null,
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
      deafChannels: async () => [],
      feedChannel: async () => MURAL_EU,
    },
    profile: {
      get: async () => ({ displayName: "Vera", donations: [] }),
      set: async () => ({ ok: true }),
      directory: async () => ({}),
    },
    notifications: { list, save: async () => ({ ok: true }) },
    estado: {
      lidas: async () => ({}),
      marcarLido: vi.fn(async () => ({ ok: true })),
      arquivo: async () => ({}),
      arquivar: async () => ({ ok: true }),
      desarquivar: async () => ({ ok: true }),
      preferencias: async () => ({}),
      definirPreferencia: async () => ({ ok: true }),
    },
    on: {
      message: (handler: (message: unknown) => void) => {
        if (emitRef) emitRef.current = handler
        return () => {}
      },
      epoch: () => () => {},
      status: (handler: (status: unknown) => void) => {
        if (statusRef) statusRef.current = handler
        return () => {}
      },
      connection: () => () => {},
      channels: () => () => {},
      lidas: (handler: (evento: { lidas: Record<string, number> }) => void) => {
        aoLidas = handler
        return () => {}
      },
      arquivo: () => () => {},
      preferencias: () => () => {},
      presence: () => () => {},
      typing: () => () => {},
      buzz: () => () => {},
      callActivity: () => () => {},
    },
    call: { on: () => () => {}, setMuted: () => {} },
  } as unknown as EnclaveBridge
}


const mencao = (seq: number, sentAt: number) => ({
  channel: HORTA,
  seq,
  sender: ANA,
  aoVivo: true,
  payload: { t: "message", id: `m${seq}`, body: "olá @eu", sentAt, mentions: [EU] },
})

/** The desktop host, with the window behind others: notices show, and the shell can close them. */
function anfitriao() {
  const show = vi.fn()
  const close = vi.fn()
  registerSystemNoticeHost({ show, close, windowInFront: () => false })
  return { show, close }
}

async function abrir() {
  const emitRef: { current: ((message: unknown) => void) | null } = { current: null }
  render(<App bridge={ponte(async () => [], emitRef)} />)
  await screen.findByRole("button", { name: strings.rail.chat })
  await vi.waitFor(() => expect(document.querySelector(".sidebar .channel-row.current .channel-name")?.textContent).toMatch(/lagar/i))
  return emitRef
}

describe("notifications read on open (1.4.14)", () => {
  it("opening the community reads the mention: the bell's entry and the system notice go", async () => {
    const { show, close } = anfitriao()
    const emitRef = await abrir()
    await act(async () => {
      emitRef.current?.(mencao(1, Date.now() - 1_000))
    })
    await vi.waitFor(() => expect(screen.getByRole("button", { name: strings.notifCenter.bellWithCount(1) })).toBeTruthy())
    expect(show).toHaveBeenCalledTimes(1)
    const id = (show.mock.calls[0]![0] as { id: string }).id
    const user = userEvent.setup()
    const horta = [...document.querySelectorAll<HTMLElement>(".sidebar .channel-row")].find((linha) => /horta/i.test(linha.textContent ?? ""))!
    await user.click(horta.querySelector(".channel-name") as HTMLElement)
    await vi.waitFor(() => expect(screen.getByRole("button", { name: strings.notifCenter.bell })).toBeTruthy())
    await vi.waitFor(() => expect(close.mock.calls.flat(2)).toContain(id))
  })

  it("a read mark from another device of the account does the same, here", async () => {
    const { show, close } = anfitriao()
    const emitRef = await abrir()
    await act(async () => {
      emitRef.current?.(mencao(1, Date.now() - 1_000))
    })
    await vi.waitFor(() => expect(screen.getByRole("button", { name: strings.notifCenter.bellWithCount(1) })).toBeTruthy())
    const id = (show.mock.calls[0]![0] as { id: string }).id
    const chegou = await vi.waitFor(() => {
      if (!aoLidas) throw new Error("the account is not connected yet")
      return aoLidas
    })
    await act(async () => {
      chegou({ lidas: { [HORTA]: Date.now() } })
    })
    await vi.waitFor(() => expect(screen.getByRole("button", { name: strings.notifCenter.bell })).toBeTruthy())
    await vi.waitFor(() => expect(close.mock.calls.flat(2)).toContain(id))
  })

  it("a read mark older than the mention leaves both", async () => {
    const { close } = anfitriao()
    const emitRef = await abrir()
    const agora = Date.now()
    await act(async () => {
      emitRef.current?.(mencao(1, agora - 1_000))
    })
    const chegou = await vi.waitFor(() => {
      if (!aoLidas) throw new Error("the account is not connected yet")
      return aoLidas
    })
    await act(async () => {
      chegou({ lidas: { [HORTA]: agora - 5_000 } })
    })
    await new Promise((r) => setTimeout(r, 100))
    expect(screen.getByRole("button", { name: strings.notifCenter.bellWithCount(1) })).toBeTruthy()
    expect(close).not.toHaveBeenCalled()
  })
})
