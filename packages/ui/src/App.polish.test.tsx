import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react"
import type { EnclaveBridge } from "./bridge.js"
import { App } from "./App.js"
import { LimitesDaContaNova } from "./components/LimitesDaContaNova.js"
import { desligarEstadoDaConta } from "./lib/estadoDaConta.js"
import { pl } from "./linguas/pl.js"
import { definirLingua, strings } from "./strings.js"
import { moradaDeTeste } from "../testes/moradas.js"

/**
 * The app drawn in Polish (1.4.14): the shell, the empty conversation, Explore,
 * the Marketplace and Settings, with the catalogue switched to `pl`.
 *
 * What this guards is not the wording (the catalogue tests do that) but the
 * wiring: every screen here reads `strings` live, so a Polish catalogue must
 * reach it whole, and no Portuguese or English sentence may leak from a text
 * written outside the catalogue. Portuguese has letters Polish never uses
 * (ç, ã, õ, â, ê, ô, á, é, í, ú), so a leak shows up as one of them.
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


/** Letters of Portuguese that Polish does not have. */
const PORTUGUESE_LETTERS = /[çãõâêôáéíúÇÃÕÁÉÍÚ]/

function noPortuguese(): void {
  // "Português" in the language picker is the one Portuguese word that belongs: each language names itself.
  const text = (document.body.textContent ?? "").replace("Português", "")
  const leak = text.match(new RegExp(`.{0,30}${PORTUGUESE_LETTERS.source}.{0,30}`))
  expect(leak?.[0] ?? null, "Portuguese text on a Polish screen").toBeNull()
}

beforeEach(() => {
  localStorage.clear()
  definirLingua("pl")
})
afterEach(() => {
  cleanup()
  desligarEstadoDaConta()
  definirLingua("pt")
})

describe("the app in Polish (1.4.14)", () => {
  it("the column and the empty conversation speak Polish", async () => {
    render(<App bridge={ponte({ canais: [], comum: OFICIAL, explorar: { listadas: {} } })} />)
    await screen.findByRole("button", { name: pl.rail!.chat! })
    await ligar()
    const vazio = (): HTMLElement => document.querySelector(".empty-state") as HTMLElement
    await waitFor(() => expect(within(vazio()).queryByRole("button", { name: pl.chat!.emptyExplore! })).not.toBeNull())
    expect(within(vazio()).getByRole("button", { name: pl.chat!.emptyAction! })).toBeTruthy()
    expect(strings.rail.chat).toBe(pl.rail!.chat)
    noPortuguese()
  })

  it("Explore opens in Polish", async () => {
    render(<App bridge={ponte({ canais: [], comum: OFICIAL, explorar: { listadas: {} } })} />)
    await screen.findByRole("button", { name: pl.rail!.chat! })
    await ligar()
    const vazio = (): HTMLElement => document.querySelector(".empty-state") as HTMLElement
    fireEvent.click(await waitFor(() => within(vazio()).getByRole("button", { name: pl.chat!.emptyExplore! })))
    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: pl.explore!.title! })).toBeTruthy())
    noPortuguese()
  })

  it("the Marketplace and Settings open in Polish", async () => {
    render(<App bridge={ponte({ canais: [], comum: OFICIAL, explorar: null })} />)
    await screen.findByRole("button", { name: pl.rail!.chat! })
    await ligar()
    fireEvent.click(screen.getByRole("button", { name: pl.rail!.marketplace! }))
    await waitFor(() => expect(screen.getByRole("heading", { level: 1, name: pl.marketplace!.title! })).toBeTruthy())
    noPortuguese()
    fireEvent.click(screen.getByRole("button", { name: pl.rail!.settings! }))
    await waitFor(() => expect(screen.getByRole("heading", { name: pl.settings!.language! })).toBeTruthy())
    noPortuguese()
  })

  it("the new-account limits list with Polish plurals, and no notice at login (F21)", async () => {
    const statusRef: { current: ((status: unknown) => void) | null } = { current: null }
    const agora = Date.now()
    const contaNova = { ate24h: agora + 23 * 3_600_000, ate72h: agora + 71 * 3_600_000, intervaloAte24hS: 30, intervaloAte72hS: 10 }
    render(<App bridge={ponte({ canais: [], comum: OFICIAL, explorar: null, statusRef, contaNova })} />)
    await screen.findByRole("button", { name: pl.rail!.chat! })
    await ligar()
    await act(async () => {
      statusRef.current?.({ code: "new-account", level: "info", route: "toast", detail: String(contaNova.ate24h) })
      await Promise.resolve()
    })
    // 1.4.16 (F21): no notice at login. The sheet, opened from a refusal, keeps its Polish list.
    expect(screen.queryByRole("button", { name: pl.contaNova!.verLimites! })).toBeNull()
    cleanup()
    render(<LimitesDaContaNova conta={contaNova} onFechar={() => {}} />)
    const folha = await screen.findByRole("dialog", { name: pl.contaNova!.limitesTitulo! })
    expect(within(folha).getAllByRole("listitem")).toHaveLength(7)
    // 5 days: the "many" form ("5 dni"), never an English or Portuguese word.
    expect(folha.textContent).toMatch(/5 dni/)
    noPortuguese()
  })
})
