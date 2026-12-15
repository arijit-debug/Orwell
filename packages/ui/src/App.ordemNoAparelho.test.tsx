import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import type { EnclaveBridge } from "./bridge.js"
import { App } from "./App.js"
import { desligarEstadoDaConta } from "./lib/estadoDaConta.js"
import { PREFERENCIA_ORDEM_DAS_COMUNIDADES } from "./lib/ordemDasComunidades.js"
import { strings } from "./strings.js"
import { moradaDeTeste } from "../testes/moradas.js"

/**
 * The rail order survives a reload right after a move (1.4.14, owner). The order goes to the
 * account as before, and the account writes its vault a few seconds later; a reload in between
 * lost it. Now the device keeps it at once, and on start the newest of the two wins: the
 * device's copy goes to the account with its own time, and a newer order from another device
 * (a later time in the account) still wins.
 */

const MURAL_EU = moradaDeTeste("mural eu", "casa.pt")
const EU = "@eu:casa.pt"
const LAGAR = "!lagar:casa.pt"
const HORTA = "!horta:casa.pt"
const ADEGA = "!adega:casa.pt"

let onConnection: ((payload: unknown) => void) | null = null
/** Connect: `online` makes the shell ask the server which community is the official one. */
async function ligar(): Promise<void> {
  await act(async () => {
    onConnection?.({ state: "online" })
    await Promise.resolve()
  })
}

beforeEach(() => {
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  desligarEstadoDaConta()
})

function ponte(opcoes: {
  statusRef?: { current: ((status: unknown) => void) | null }
  estado?: NonNullable<EnclaveBridge["estado"]>
  lock?: () => Promise<{ ok: boolean }>
  connect?: () => Promise<{ ok: boolean }>
  unlock?: (secret: string | null) => Promise<{ ok: boolean }>
  destroy?: () => Promise<{ ok: boolean }>
  canais?: string[]
  denuncias?: NonNullable<EnclaveBridge["denuncias"]>
  comum?: string
}): EnclaveBridge {
  return {
    vault: {
      status: async () => ({ exists: true, supportsOsProtection: true }),
      unlock: vi.fn(opcoes.unlock ?? (async () => ({ ok: true }))),
      create: async () => ({ ok: true }),
      lock: opcoes.lock ?? (async () => ({ ok: true })),
      destroy: opcoes.destroy ?? (async () => ({ ok: true })),
    },
    identity: {
      load: async () => ({ address: EU, accountId: "eu" }),
      create: async () => ({ address: EU, accountId: "eu" }),
    },
    session: {
      connect: opcoes.connect ?? (async () => ({ ok: true })),
      capabilities: async () => ["mls"],
      setVisible: async () => ({ ok: true }),
      ...(opcoes.comum ? { commonRoom: async () => opcoes.comum ?? null } : {}),
    },
    channels: {
      list: async () => opcoes.canais ?? [LAGAR],
      create: async () => ({ ok: true }),
      invite: async () => ({ ok: true }),
      channelInvites: async () => [],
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
    notifications: { list: async () => [], save: async () => ({ ok: true }) },
    ...(opcoes.estado ? { estado: opcoes.estado } : {}),
    ...(opcoes.denuncias ? { denuncias: opcoes.denuncias } : {}),
    on: {
      message: () => () => {},
      epoch: () => () => {},
      status: (handler: (status: unknown) => void) => {
        if (opcoes.statusRef) opcoes.statusRef.current = handler
        return () => {}
      },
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
      lidas: () => () => {},
      arquivo: () => () => {},
      preferencias: () => () => {},
    },
    call: { on: () => () => {}, setMuted: () => {} },
  } as unknown as EnclaveBridge
}


/**
 * The account as the core keeps it: each preference with its time, the newest wins (the core's
 * `fundirPreferencias` rule). `perde` drops writes, as a reload before the vault is written does.
 */
function contaFalsa(inicial: Record<string, { valor: string; at: number }> = {}) {
  const marcas = { ...inicial }
  const estado = {
    perde: false,
    marcas,
    lidas: async () => ({}),
    marcarLido: vi.fn(async () => ({ ok: true })),
    arquivo: async () => ({}),
    arquivar: vi.fn(async () => ({ ok: true })),
    desarquivar: vi.fn(async () => ({ ok: true })),
    preferencias: async () => Object.fromEntries(Object.entries(marcas).map(([k, m]) => [k, m.valor])),
    definirPreferencia: vi.fn(async (chave: string, valor: string, at?: number) => {
      if (estado.perde) return { ok: true }
      const marca = at === undefined ? Math.max(Date.now(), (marcas[chave]?.at ?? 0) + 1) : Math.min(at, Date.now())
      if ((marcas[chave]?.at ?? -1) < marca && marcas[chave]?.valor !== valor) marcas[chave] = { valor, at: marca }
      return { ok: true }
    }),
  }
  return estado
}

const nomesNaBarra = (): string[] =>
  [...document.querySelectorAll(".sidebar .channel-row .channel-name")].map((nome) => nome.textContent ?? "")

beforeEach(() => {
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  desligarEstadoDaConta()
})

async function moverAPrimeiraParaBaixo(): Promise<void> {
  const primeira = document.querySelectorAll<HTMLElement>(".sidebar .channel-row")[0]!
  fireEvent.contextMenu(primeira, { clientX: 10, clientY: 10 })
  fireEvent.click(await screen.findByRole("menuitem", { name: strings.menu.moverParaBaixo }))
}

describe("the rail order across a reload (1.4.14)", () => {
  it("a reload right after a move keeps the new order (the account had not stored it yet)", async () => {
    const conta = contaFalsa()
    render(<App bridge={ponte({ estado: conta as never, canais: [LAGAR, HORTA, ADEGA] })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await waitFor(() => expect(nomesNaBarra().length).toBe(3))
    // The account loses this write: the app reloads before its vault is written.
    conta.perde = true
    await moverAPrimeiraParaBaixo()
    await waitFor(() => expect(nomesNaBarra()[0]).toMatch(/horta/i))
    cleanup()
    desligarEstadoDaConta()
    conta.perde = false
    render(<App bridge={ponte({ estado: conta as never, canais: [LAGAR, HORTA, ADEGA] })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await waitFor(() => expect(nomesNaBarra().length).toBe(3))
    await waitFor(() => expect(nomesNaBarra()).toEqual([expect.stringMatching(/horta/i), expect.stringMatching(/lagar/i), expect.stringMatching(/adega/i)]))
    // And the account gets it, with the device's time.
    expect(conta.marcas[PREFERENCIA_ORDEM_DAS_COMUNIDADES]?.valor).toBe(`${HORTA} ${LAGAR} ${ADEGA}`)
    // The first in the order is the selected one.
    await waitFor(() => expect(document.querySelector(".sidebar .channel-row.current .channel-name")?.textContent).toMatch(/horta/i))
  })

  it("a newer order from another device wins over this device's older copy", async () => {
    const conta = contaFalsa()
    render(<App bridge={ponte({ estado: conta as never, canais: [LAGAR, HORTA, ADEGA] })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await waitFor(() => expect(nomesNaBarra().length).toBe(3))
    conta.perde = true
    await moverAPrimeiraParaBaixo()
    await waitFor(() => expect(nomesNaBarra()[0]).toMatch(/horta/i))
    cleanup()
    desligarEstadoDaConta()
    conta.perde = false
    // Later, on another device: Adega first.
    conta.marcas[PREFERENCIA_ORDEM_DAS_COMUNIDADES] = { valor: `${ADEGA} ${LAGAR} ${HORTA}`, at: Date.now() + 1_000 }
    render(<App bridge={ponte({ estado: conta as never, canais: [LAGAR, HORTA, ADEGA] })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await waitFor(() => expect(nomesNaBarra().length).toBe(3))
    await act(async () => {
      await new Promise((r) => setTimeout(r, 100))
    })
    expect(nomesNaBarra()[0]).toMatch(/adega/i)
    expect(conta.marcas[PREFERENCIA_ORDEM_DAS_COMUNIDADES]?.valor).toBe(`${ADEGA} ${LAGAR} ${HORTA}`)
  })

  it("each account on the device keeps its own copy", async () => {
    const conta = contaFalsa()
    render(<App bridge={ponte({ estado: conta as never, canais: [LAGAR, HORTA, ADEGA] })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await waitFor(() => expect(nomesNaBarra().length).toBe(3))
    await moverAPrimeiraParaBaixo()
    await waitFor(() => expect(nomesNaBarra()[0]).toMatch(/horta/i))
    const chaves = Object.keys(localStorage).filter((k) => localStorage.getItem(k)?.includes(HORTA))
    expect(chaves).toHaveLength(1)
    expect(chaves[0]).toContain(EU)
  })
})
