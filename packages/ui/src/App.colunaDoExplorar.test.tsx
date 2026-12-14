import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { App } from "./App.js"
import { strings } from "./strings.js"
import { shellBench } from "./testes/shellBench.js"

/**
 * Explore is its own page (1.4.13), as the Marketplace (see
 * `App.colunaDoMarketplace.test.tsx`). On a computer it drew the channel
 * column on its left, titled "Settings", with only "Add friends" in it: the
 * column has no branch for Explore. No column, and the page takes the width
 * (`.app.sem-barra`).
 */

afterEach(cleanup)

const LAGAR = "!lagar:casa.pt"

async function abrir(): Promise<ReturnType<typeof userEvent.setup>> {
  const { bridge } = shellBench({ channels: [LAGAR], history: async () => [] })
  ;(bridge as { explore?: unknown }).explore = {
    available: async () => true,
    index: async () => ({ listings: [], rejected: 0 }),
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
  }
  // Explore is asked for once online (`explore.available`, as the server announces it in hello.ok).
  ;(bridge.on as { connection: unknown }).connection = (h: (e: { state: string }) => void) => {
    setTimeout(() => h({ state: "online" }), 0)
    return () => {}
  }
  render(<App bridge={bridge} />)
  await screen.findByRole("button", { name: strings.rail.chat })
  return userEvent.setup()
}

describe("the channel column and Explore", () => {
  it("Explore draws no channel column, and takes the width", async () => {
    const user = await abrir()
    await user.click(await screen.findByRole("button", { name: "Explorar comunidades" }))
    expect(await screen.findByRole("heading", { level: 1, name: strings.explore.title })).toBeTruthy()
    expect(document.querySelector("aside.sidebar")).toBeNull()
    expect(screen.queryByRole("button", { name: strings.sidebar.addFriend })).toBeNull()
    expect(document.querySelector(".app")?.classList.contains("sem-barra")).toBe(true)
  })

  it("back on Communities, the column returns", async () => {
    const user = await abrir()
    await user.click(await screen.findByRole("button", { name: "Explorar comunidades" }))
    await user.click(screen.getAllByRole("button", { name: strings.rail.chat })[0] as HTMLElement)
    expect(document.querySelector("aside.sidebar")).not.toBeNull()
    expect(document.querySelector(".app")?.classList.contains("sem-barra")).toBe(false)
  })
})
