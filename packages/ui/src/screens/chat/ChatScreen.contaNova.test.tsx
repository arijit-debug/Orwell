import { act, cleanup } from "@testing-library/react"
import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { strings } from "../../strings.js"
import { abrirConversa, LAGAR } from "../../testes/conversaDeTeste.js"

/**
 * A new account in the official community, through the whole app (1.4.16, F21):
 * nothing at login and nothing before a try; the common room's rate is said under
 * the box of that channel, never in a toast.
 */
afterEach(cleanup)
beforeEach(() => localStorage.clear())

const HORA = 3_600_000
const janela = (): { ate24h: number; ate72h: number; intervaloAte24hS: number; intervaloAte72hS: number } => ({
  ate24h: Date.now() + 5.5 * HORA,
  ate72h: Date.now() + 53 * HORA,
  intervaloAte24hS: 30,
  intervaloAte72hS: 10,
})

describe("ChatScreen: a new account's limits (F21)", { timeout: 60_000 }, () => {
  it("at login and before any try: no notice, no toast, the box as an old account's", async () => {
    const estado: { current: ((status: unknown) => void) | null } = { current: null }
    await abrirConversa({ comum: LAGAR, contaNova: janela(), estado })
    await act(async () => {
      estado.current?.({ code: "new-account", level: "info", route: "toast", detail: String(Date.now() + HORA) })
      await Promise.resolve()
    })
    expect(document.body.textContent).not.toContain(strings.contaNova.aviso)
    expect(document.querySelector(".aviso-de-limite")).toBeNull()
    expect(document.querySelector(".toast-stack")?.textContent ?? "").toBe("")
    expect([...document.querySelectorAll<HTMLInputElement>('.chat-composer input[type="file"]')].some((campo) => campo.disabled)).toBe(false)
  })

  it("the common room held a message: under the box, the interval and the time left, and no toast", async () => {
    const estado: { current: ((status: unknown) => void) | null } = { current: null }
    await abrirConversa({ comum: LAGAR, contaNova: janela(), estado })
    await act(async () => {
      estado.current?.({ code: "new-account-slow", level: "info", route: "toast", detail: "30", channel: LAGAR })
      await Promise.resolve()
    })
    const aviso = document.querySelector<HTMLElement>(".chat-composer .aviso-de-limite")!
    expect(aviso.textContent).toContain("As contas recentes podem enviar uma mensagem a cada 30 segundos. Este limite termina dentro de 6 h.")
    expect(aviso.textContent).toContain(strings.limitesDaConta.consultar)
    expect(document.querySelector(".toast-stack")?.textContent ?? "").not.toContain("30")
  })
})
