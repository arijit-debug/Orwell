import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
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
 * "Communities" opens the first (1.4.14, owner): tapping Communities (the phone's tab, the
 * computer's rail button, coming back from Explore, Friends, the Marketplace or You) selects
 * the FIRST community in the rail order, not the last opened one and not none. The official
 * community, when it is first and not ready, is waited for as at start-up (at most 3 s).
 */

const MURAL_EU = moradaDeTeste("mural eu", "casa.pt")
const EU = "@eu:casa.pt"
const LAGAR = "!lagar:casa.pt"
const HORTA = "!horta:casa.pt"
const ADEGA = "!adega:casa.pt"
const OFICIAL = "!orwell:casa.pt"
let onChannelsBruto: ((evento: { channels: string[] }) => void) | null = null
let aoPreferencias: ((evento: { preferencias: Record<string, string> }) => void) | null = null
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
      rooms: () => [],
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
      preferencias: (handler: (evento: { preferencias: Record<string, string> }) => void) => {
        aoPreferencias = handler
        return () => {
          aoPreferencias = null
        }
      },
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


const linha = (nome: RegExp): HTMLElement =>
  [...document.querySelectorAll<HTMLElement>(".sidebar .channel-row")].find((l) => nome.test(l.querySelector(".channel-name")?.textContent ?? ""))!
const botaoDoCarril = (nome: string): HTMLElement => document.querySelector<HTMLElement>(`.rail-btn[aria-label="${nome}"]`)!
/** Select a community in the sidebar, as a click does. */
const escolher = (nome: RegExp): void => {
  fireEvent.click(linha(nome).querySelector("button.channel") as HTMLElement)
}

function noTelemovel(): void {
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
}
const activaNoCarril = (): string | null => document.querySelector(".carril-comunidades .carril-comunidade.active")?.getAttribute("aria-label") ?? null
const separador = (nome: string): HTMLElement =>
  [...document.querySelectorAll<HTMLElement>("nav.separadores button")].find((b) => (b.getAttribute("aria-label") ?? b.textContent ?? "").trim().startsWith(nome))!

describe("Communities opens the first community in the rail order (1.4.14)", () => {
  it("computer: after opening another one and going to the Marketplace, Communities selects the first (the core's first, no stored order)", async () => {
    render(<App bridge={ponte({ estado: estadoFalso(), canais: [LAGAR, HORTA, ADEGA] })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await waitFor(() => expect(seleccionada()).toMatch(/lagar/i))
    escolher(/adega/i)
    await waitFor(() => expect(seleccionada()).toMatch(/adega/i))
    fireEvent.click(botaoDoCarril(strings.rail.marketplace))
    fireEvent.click(botaoDoCarril(strings.rail.chat))
    await waitFor(() => expect(seleccionada()).toMatch(/lagar/i))
  })

  it("computer: with the official community first (a member, no stored order)", async () => {
    const lista = { atual: [LAGAR, HORTA, OFICIAL] }
    render(<App bridge={ponte({ estado: estadoFalso(MEMBRO), lista: () => lista.atual, comum: OFICIAL })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await act(async () => {
      onConnection?.({ state: "online" })
      await Promise.resolve()
    })
    await waitFor(() => expect(seleccionada()).toBe(NOME_CANAL_OFICIAL))
    escolher(/horta/i)
    await waitFor(() => expect(seleccionada()).toMatch(/horta/i))
    fireEvent.click(botaoDoCarril(strings.rail.marketplace))
    fireEvent.click(botaoDoCarril(strings.rail.chat))
    await waitFor(() => expect(seleccionada()).toBe(NOME_CANAL_OFICIAL))
  })

  it("computer: with another community first in the person's order, and after a reorder", async () => {
    const estado = estadoFalso({ ...MEMBRO, [PREFERENCIA_ORDEM_DAS_COMUNIDADES]: `${HORTA} ${OFICIAL} ${LAGAR}` })
    const lista = { atual: [LAGAR, HORTA, OFICIAL] }
    render(<App bridge={ponte({ estado, lista: () => lista.atual, comum: OFICIAL })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await act(async () => {
      onConnection?.({ state: "online" })
      await Promise.resolve()
    })
    await waitFor(() => expect(seleccionada()).toMatch(/horta/i))
    escolher(/lagar/i)
    await waitFor(() => expect(seleccionada()).toMatch(/lagar/i))
    fireEvent.click(botaoDoCarril(strings.rail.chat))
    await waitFor(() => expect(seleccionada()).toMatch(/horta/i))
    // Reorder: Lagar to the top ("Para cima" twice).
    for (let vez = 0; vez < 2; vez++) {
      fireEvent.contextMenu(linha(/lagar/i), { clientX: 10, clientY: 10 })
      fireEvent.click(await screen.findByRole("menuitem", { name: strings.menu.moverParaCima }))
    }
    await waitFor(() => expect(document.querySelector(".sidebar .channel-row .channel-name")?.textContent).toMatch(/lagar/i))
    escolher(/horta/i)
    fireEvent.click(botaoDoCarril(strings.rail.marketplace))
    fireEvent.click(botaoDoCarril(strings.rail.chat))
    await waitFor(() => expect(seleccionada()).toMatch(/lagar/i))
  })

  it("computer: the official community first and not ready yet: Communities waits for it (at most 3 s), then selects it", async () => {
    const lista = { atual: [LAGAR, HORTA] }
    render(<App bridge={ponte({ estado: estadoFalso({ ...MEMBRO, [PREFERENCIA_ORDEM_DAS_COMUNIDADES]: `${HORTA} ${LAGAR}` }), lista: () => lista.atual, comum: OFICIAL })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await waitFor(() => expect(seleccionada()).toMatch(/horta/i))
    // Another device moved the official community to first, before it arrived here.
    await act(async () => {
      aoPreferencias?.({ preferencias: { ...MEMBRO, [PREFERENCIA_ORDEM_DAS_COMUNIDADES]: `${OFICIAL} ${HORTA} ${LAGAR}` } })
    })
    fireEvent.click(botaoDoCarril(strings.rail.marketplace))
    fireEvent.click(botaoDoCarril(strings.rail.chat))
    await chegaAOficial(lista)
    await waitFor(() => expect(seleccionada()).toBe(NOME_CANAL_OFICIAL))
  })

  it("phone: the Communities tab, coming back from the Marketplace, marks the first on the rail", async () => {
    noTelemovel()
    render(<App bridge={ponte({ estado: estadoFalso({ [PREFERENCIA_ORDEM_DAS_COMUNIDADES]: `${ADEGA} ${LAGAR} ${HORTA}` }), canais: [LAGAR, HORTA, ADEGA] })} />)
    await waitFor(() => expect(activaNoCarril()).toMatch(/adega/i))
    fireEvent.click(document.querySelector<HTMLElement>('.carril-comunidades .carril-comunidade[aria-label="horta"]')!)
    await waitFor(() => expect(activaNoCarril()).toMatch(/horta/i))
    fireEvent.click(separador("Marketplace"))
    fireEvent.click(separador("Comunidades"))
    await waitFor(() => expect(activaNoCarril()).toMatch(/adega/i))
  })
})
