import { beforeEach, describe, expect, it, vi } from "vitest"
import {
  CONTA_CRIADA_AGORA_KEY,
  CONTA_CRIADA_MUDOU,
  contaCriadaAgora,
  contaEnviouMensagem,
  marcarContaCriadaAgora,
} from "./contaCriadaAgora.js"

/**
 * 1.4.16 F10a: the account file is asked for after the first message, not at
 * creation. The mark lives in `sessionStorage`, per account, as a fingerprint.
 */

beforeEach(() => {
  sessionStorage.clear()
  localStorage.clear()
})

describe("the account created in this session", () => {
  it("marked at creation", async () => {
    expect(await contaCriadaAgora("@ana:s")).toBe(false)
    await marcarContaCriadaAgora("@ana:s")
    expect(await contaCriadaAgora("@ana:s")).toBe(true)
    // Another account of the same browser is not marked.
    expect(await contaCriadaAgora("@bruno:s")).toBe(false)
    // A fingerprint, never the address in the clear.
    expect(sessionStorage.getItem(CONTA_CRIADA_AGORA_KEY)).not.toContain("ana")
  })

  it("cleared at the first sent message", async () => {
    await marcarContaCriadaAgora("@ana:s")
    await marcarContaCriadaAgora("@bruno:s")
    const ouvir = vi.fn()
    window.addEventListener(CONTA_CRIADA_MUDOU, ouvir)
    await contaEnviouMensagem("@ana:s")
    window.removeEventListener(CONTA_CRIADA_MUDOU, ouvir)
    expect(await contaCriadaAgora("@ana:s")).toBe(false)
    expect(await contaCriadaAgora("@bruno:s")).toBe(true)
    expect(ouvir).toHaveBeenCalledOnce()
    // A second message changes nothing and says nothing.
    const outraVez = vi.fn()
    window.addEventListener(CONTA_CRIADA_MUDOU, outraVez)
    await contaEnviouMensagem("@ana:s")
    window.removeEventListener(CONTA_CRIADA_MUDOU, outraVez)
    expect(outraVez).not.toHaveBeenCalled()
  })

  it("not there in a new session", async () => {
    await marcarContaCriadaAgora("@ana:s")
    // A new session of the browser starts with an empty `sessionStorage`.
    sessionStorage.clear()
    expect(await contaCriadaAgora("@ana:s")).toBe(false)
    // Nothing was written where it would outlive the session.
    expect(localStorage.length).toBe(0)
  })

  it("never throws when the storage is locked", async () => {
    const fechado = {
      getItem: () => {
        throw new Error("locked")
      },
      setItem: () => {
        throw new Error("locked")
      },
      removeItem: () => {
        throw new Error("locked")
      },
    }
    await expect(marcarContaCriadaAgora("@ana:s", fechado)).resolves.toBeUndefined()
    expect(await contaCriadaAgora("@ana:s", fechado)).toBe(false)
    await expect(contaEnviouMensagem("@ana:s", fechado)).resolves.toBeUndefined()
  })
})
