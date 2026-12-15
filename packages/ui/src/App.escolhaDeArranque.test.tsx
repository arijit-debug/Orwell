import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react"
import { PREFERENCIA_SALA_COMUM, SALA_COMUM_ENTRAR } from "@enclave/client-core"
import type { EnclaveBridge } from "./bridge.js"
import { App } from "./App.js"
import { desligarEstadoDaConta } from "./lib/estadoDaConta.js"
import { ESPERA_PELA_OFICIAL_MS } from "./lib/escolhaDeArranque.js"
import { PREFERENCIA_ORDEM_DAS_COMUNIDADES } from "./lib/ordemDasComunidades.js"
import { NOME_CANAL_OFICIAL } from "./lib/oficial.js"
import { strings } from "./strings.js"
import { moradaDeTeste } from "../testes/moradas.js"

/**
 * The community selected when the app opens (1.4.14): the FIRST one
 * in the rail order. The official community comes with `hello.ok`, after the communities
 * the vault restores; when it is first, the start-up selection waits for it (at most
 * `ESPERA_PELA_OFICIAL_MS`) instead of selecting another one and leaving the rail to put
 * the official one above it.
 */

const MURAL_EU = moradaDeTeste("mural eu", "casa.pt")
const EU = "@eu:casa.pt"
const LAGAR = "!lagar:casa.pt"
const HORTA = "!horta:casa.pt"
const ADEGA = "!adega:casa.pt"
const OFICIAL = "!orwell:casa.pt"
let onChannelsBruto: ((evento: { channels: string[] }) => void) | null = null
const MEMBRO = { [PREFERENCIA_SALA_COMUM]: SALA_COMUM_ENTRAR }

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
  lista?: () => string[]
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
      list: async () => (opcoes.lista ? opcoes.lista() : (opcoes.canais ?? [LAGAR])),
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
      channels: (handler: (evento: { channels: string[] }) => void) => {
        onChannelsBruto = handler

        return () => {
          onChannelsBruto = null
        }
      },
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

function estadoFalso(preferencias: Record<string, string> = {}): NonNullable<EnclaveBridge["estado"]> & { lidasGuardadas: Record<string, number> } {
  const lidasGuardadas: Record<string, number> = {}
  return {
    lidasGuardadas,
    lidas: async () => ({ ...lidasGuardadas }),
    marcarLido: vi.fn(async (channel: string, at: number) => {
      if ((lidasGuardadas[channel] ?? -1) < at) lidasGuardadas[channel] = at
      return { ok: true }
    }),
    arquivo: async () => ({}),
    arquivar: vi.fn(async () => ({ ok: true })),
    desarquivar: vi.fn(async () => ({ ok: true })),
    preferencias: async () => ({ ...preferencias }),
    definirPreferencia: vi.fn(async () => ({ ok: true })),
  }
}


beforeEach(() => {
  localStorage.clear()
})
afterEach(() => {
  cleanup()
  desligarEstadoDaConta()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

/** The selected community on a computer: the sidebar's current row. */
const seleccionada = (): string | null => document.querySelector(".sidebar .channel-row.current .channel-name")?.textContent ?? null

/** Every community that was ever the selected one, in order: a jump shows as two entries. */
function historicoDaSeleccao(ler: () => string | null): string[] {
  const vistas: string[] = []
  const notar = (): void => {
    const agora = ler()
    if (agora !== null && vistas[vistas.length - 1] !== agora) vistas.push(agora)
  }
  new MutationObserver(notar).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "aria-current"] })
  return vistas
}

/** The server answers: online, the official community is known, and the core's list now has it. */
async function chegaAOficial(lista: { atual: string[] }): Promise<void> {
  lista.atual = [...lista.atual, OFICIAL]
  await act(async () => {
    onConnection?.({ state: "online" })
    await Promise.resolve()
  })
  await act(async () => {
    onChannelsBruto?.({ channels: lista.atual })
    await Promise.resolve()
  })
}

describe("the community selected at start-up is the first in the rail order (1.4.14)", () => {
  it("a member with no stored order (a reload): waits for the official community and selects it; never another one first", async () => {
    const lista = { atual: [LAGAR, HORTA] }
    const vistas = historicoDaSeleccao(seleccionada)
    render(<App bridge={ponte({ estado: estadoFalso(MEMBRO), lista: () => lista.atual, comum: OFICIAL })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await waitFor(() => expect(document.querySelectorAll(".sidebar .channel-row").length).toBe(2))
    // The vault's communities are there; the official one is not yet: nothing is selected.
    await new Promise((r) => setTimeout(r, 300))
    expect(seleccionada()).toBeNull()
    await chegaAOficial(lista)
    await waitFor(() => expect(seleccionada()).toBe(NOME_CANAL_OFICIAL))
    expect(vistas).toEqual([NOME_CANAL_OFICIAL])
  })

  it("the ceiling: the official community does not come within 3 s, so the first one that is there is selected then, and no jump later", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const lista = { atual: [LAGAR, HORTA] }
    const vistas = historicoDaSeleccao(seleccionada)
    render(<App bridge={ponte({ estado: estadoFalso(MEMBRO), lista: () => lista.atual, comum: OFICIAL })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await waitFor(() => expect(document.querySelectorAll(".sidebar .channel-row").length).toBe(2))
    await act(async () => {
      vi.advanceTimersByTime(ESPERA_PELA_OFICIAL_MS - 500)
    })
    expect(seleccionada()).toBeNull()
    await act(async () => {
      vi.advanceTimersByTime(600)
    })
    await waitFor(() => expect(seleccionada()).toMatch(/lagar/i))
    // It comes late: the rail puts it first, the selection stays.
    await chegaAOficial(lista)
    await waitFor(() => expect(document.querySelectorAll(".sidebar .channel-row").length).toBe(3))
    expect(seleccionada()).toMatch(/lagar/i)
    expect(vistas).toHaveLength(1)
  })

  it("a person who moved another community to first: that one, at once, no wait", async () => {
    const lista = { atual: [LAGAR, HORTA] }
    const vistas = historicoDaSeleccao(seleccionada)
    const estado = estadoFalso({ ...MEMBRO, [PREFERENCIA_ORDEM_DAS_COMUNIDADES]: `${HORTA} ${OFICIAL} ${LAGAR}` })
    render(<App bridge={ponte({ estado, lista: () => lista.atual, comum: OFICIAL })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await waitFor(() => expect(seleccionada()).toMatch(/horta/i))
    await chegaAOficial(lista)
    await waitFor(() => expect(document.querySelectorAll(".sidebar .channel-row").length).toBe(3))
    expect(seleccionada()).toMatch(/horta/i)
    expect(vistas).toHaveLength(1)
  })

  it("a stored order with the official community first: waits for it as well", async () => {
    const lista = { atual: [LAGAR, HORTA] }
    const vistas = historicoDaSeleccao(seleccionada)
    const estado = estadoFalso({ ...MEMBRO, [PREFERENCIA_ORDEM_DAS_COMUNIDADES]: `${OFICIAL} ${HORTA} ${LAGAR}` })
    render(<App bridge={ponte({ estado, lista: () => lista.atual, comum: OFICIAL })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await waitFor(() => expect(document.querySelectorAll(".sidebar .channel-row").length).toBe(2))
    await new Promise((r) => setTimeout(r, 300))
    expect(seleccionada()).toBeNull()
    await chegaAOficial(lista)
    await waitFor(() => expect(seleccionada()).toBe(NOME_CANAL_OFICIAL))
    expect(vistas).toEqual([NOME_CANAL_OFICIAL])
  })

  it("the stored order decides even without the official community: its first, not the core's first", async () => {
    const estado = estadoFalso({ [PREFERENCIA_ORDEM_DAS_COMUNIDADES]: `${ADEGA} ${LAGAR}` })
    render(<App bridge={ponte({ estado, canais: [LAGAR, HORTA, ADEGA] })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await waitFor(() => expect(seleccionada()).toMatch(/adega/i))
  })

  it("not a member of the official community: the first in the core's order, at once", async () => {
    render(<App bridge={ponte({ estado: estadoFalso(), canais: [LAGAR, HORTA] })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await waitFor(() => expect(seleccionada()).toMatch(/lagar/i))
  })

  it("on the phone: the rail marks the official community as the selected one, and nothing else before it", async () => {
    vi.stubGlobal(
      "matchMedia",
      vi.fn((consulta: string) => ({
        matches: consulta === "(max-width: 840px)" || consulta.includes("pointer: coarse") || consulta.includes("hover: none"),
        media: consulta,
        addEventListener: () => {},
        removeEventListener: () => {},
        addListener: () => {},
        removeListener: () => {},
      })),
    )
    const lista = { atual: [LAGAR, HORTA] }
    const activa = (): string | null => document.querySelector(".carril-comunidades .carril-comunidade.active")?.getAttribute("aria-label") ?? null
    const vistas = historicoDaSeleccao(activa)
    render(<App bridge={ponte({ estado: estadoFalso(MEMBRO), lista: () => lista.atual, comum: OFICIAL })} />)
    const carril = await waitFor(() => {
      const c = document.querySelector(".carril-comunidades")
      if (!c) throw new Error("no rail")
      return c as HTMLElement
    })
    await waitFor(() => expect(within(carril).getAllByRole("button").length).toBe(3))
    await new Promise((r) => setTimeout(r, 300))
    expect(activa()).toBeNull()
    await chegaAOficial(lista)
    await waitFor(() => expect(activa()).toBe(NOME_CANAL_OFICIAL))
    expect(vistas).toEqual([NOME_CANAL_OFICIAL])
  })
})
