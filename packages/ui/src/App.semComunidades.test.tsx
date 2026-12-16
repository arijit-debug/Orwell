import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { EnclaveBridge } from "./bridge.js"
import { App } from "./App.js"
import { LimitesDaContaNova } from "./components/LimitesDaContaNova.js"
import { desligarEstadoDaConta } from "./lib/estadoDaConta.js"
import { strings } from "./strings.js"
import { moradaDeTeste } from "../testes/moradas.js"

/**
 * A solo newcomer with no community (1.4.13, Reddit feedback). Joining the official
 * community is chosen at sign-up, and the column has no button for it (since
 * 09/12/2026). So the empty conversation must offer the two paths that exist:
 * "Explore communities" (only when the server has Explore) and "Create a
 * community", and say in one line that communities are private and founders list
 * theirs in Explore from Properties. The line about the official community shows
 * only when it really is listed in Explore: nothing lists it automatically.
 */

const MURAL_EU = moradaDeTeste("mural eu", "casa.pt")
const EU = "@eu:casa.pt"
const OFICIAL = "!orwell:casa.pt"

let onConnection: ((payload: unknown) => void) | null = null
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
  contaNova?: { ate24h: number; ate72h: number; intervaloAte24hS: number; intervaloAte72hS: number }
  explorar?: { listadas: Record<string, unknown>; oficial?: { canal: string; membros: number } } | null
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
      ...(opcoes.contaNova ? { contaNova: async () => opcoes.contaNova ?? null } : {}),
    },
    channels: {
      list: async () => opcoes.canais ?? [],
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
    ...(opcoes.explorar
      ? {
          explore: {
            available: async () => true,
            index: async () => ({ listings: [], rejected: 0, ...(opcoes.explorar?.oficial ? { oficial: opcoes.explorar.oficial } : {}) }),
            join: async () => "",
            canManage: async () => false,
            stateOf: async () => null,
            freeSlots: async () => 4,
            publish: async () => ({ ok: true }),
            withdraw: async () => ({ ok: true }),
            linkCreate: async () => "",
            linkJoin: async () => "",
            linkRevoke: async () => ({ ok: true }),
            links: async () => [],
            report: async () => ({ ok: true }),
            listedStates: async () => opcoes.explorar?.listadas ?? {},
          },
        }
      : {}),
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

const vazio = (): HTMLElement => document.querySelector(".empty-state") as HTMLElement

describe("a newcomer with no community (1.4.13)", () => {
  it("with Explore on the server: the empty conversation offers Explore and Create, and says communities are private", async () => {
    render(<App bridge={ponte({ canais: [], comum: OFICIAL, explorar: { listadas: {} } })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await ligar()
    await waitFor(() => expect(within(vazio()).queryByRole("button", { name: strings.chat.emptyExplore })).not.toBeNull())
    expect(within(vazio()).getByRole("button", { name: strings.chat.emptyAction })).toBeTruthy()
    expect(vazio().textContent).toContain("As comunidades são privadas. Quem funda uma pode mostrá-la no Explorar, nas Propriedades.")
    // The official community is not listed: no line promises it.
    expect(vazio().textContent).not.toContain(strings.chat.emptyOficialNoExplorar)
    // No button to join the official community (09/12/2026).
    expect(screen.queryByRole("button", { name: /official/i })).toBeNull()
    fireEvent.click(within(vazio()).getByRole("button", { name: strings.chat.emptyExplore }))
    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: strings.explore.title })).toBeTruthy())
    // The Explore list says the same line when it is empty.
    await waitFor(() => expect(document.body.textContent).toContain("As comunidades são privadas. Quem funda uma pode mostrá-la no Explorar, nas Propriedades."))
  })

  it("the line about the official community shows only when the server has it in Explore", async () => {
    render(<App bridge={ponte({ canais: [], comum: OFICIAL, explorar: { listadas: {}, oficial: { canal: OFICIAL, membros: 3 } } })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await ligar()
    await waitFor(() => expect(vazio().textContent).toContain(strings.chat.emptyOficialNoExplorar))
  })

  it("without Explore on the server: no dead Explore button, Create stays", async () => {
    render(<App bridge={ponte({ canais: [], comum: OFICIAL, explorar: null })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await ligar()
    await waitFor(() => expect(within(vazio()).getByRole("button", { name: strings.chat.emptyAction })).toBeTruthy())
    expect(within(vazio()).queryByRole("button", { name: strings.chat.emptyExplore })).toBeNull()
    expect(vazio().textContent).not.toContain("Explorar")
  })

  it("a new account at login: no notice (1.4.16, F21); the sheet of limits still names each one, with when it ends", async () => {
    const statusRef: { current: ((status: unknown) => void) | null } = { current: null }
    const agora = Date.now()
    const contaNova = { ate24h: agora + 23 * 3_600_000, ate72h: agora + 71 * 3_600_000, intervaloAte24hS: 30, intervaloAte72hS: 10 }
    render(<App bridge={ponte({ canais: [], comum: OFICIAL, explorar: null, statusRef, contaNova })} />)
    await screen.findByRole("button", { name: strings.rail.chat })
    await ligar()
    await act(async () => {
      statusRef.current?.({ code: "new-account", level: "info", route: "toast", detail: String(contaNova.ate24h) })
      await Promise.resolve()
    })
    // "Nunca aparece a quem não bateu no limite": no toast, no button, before any try.
    expect(screen.queryByRole("button", { name: strings.contaNova.verLimites })).toBeNull()
    expect(document.body.textContent).not.toContain(strings.contaNova.aviso)
    cleanup()
    // The sheet "Porquê este limite?" opens: the approved lead, and the list as before.
    render(<LimitesDaContaNova conta={contaNova} onFechar={() => {}} />)
    const folha = await screen.findByRole("dialog", { name: strings.contaNova.limitesTitulo })
    expect(folha.textContent).toContain(strings.contaNova.limitesLead)
    expect(within(folha).getAllByRole("listitem")).toHaveLength(7)
    expect(folha.textContent).toContain("podes votar daqui a 5 dias")
  })
})
