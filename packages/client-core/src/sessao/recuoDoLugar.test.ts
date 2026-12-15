import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { FOLGA_DO_RECUO_MS, RECUO_DO_LUGAR_MAX_MS, RECUOS_SEGUIDOS, RecuoDosLugares } from "./recuoDoLugar.js"

describe("RecuoDosLugares", () => {
  let pendentes: Set<string>
  let pedidos: string[]
  let recuo: RecuoDosLugares

  beforeEach(() => {
    vi.useFakeTimers()
    pendentes = new Set(["dm"])
    pedidos = []
    recuo = new RecuoDosLugares({ pendente: (canal) => pendentes.has(canal), pedir: (canal) => pedidos.push(canal) })
  })
  afterEach(() => {
    recuo.largar()
    vi.useRealTimers()
  })

  it("a refused request of a pending seat is asked again when the server's wait is over", () => {
    recuo.aoRecibo("dm", 4 * 60_000)
    vi.advanceTimersByTime(4 * 60_000 - 1)
    expect(pedidos).toEqual([])
    vi.advanceTimersByTime(1 + FOLGA_DO_RECUO_MS)
    expect(pedidos).toEqual(["dm"])
  })

  it("never waits thirty minutes: the wait is at most the server's ten-minute window", () => {
    recuo.aoRecibo("dm", 30 * 60_000)
    vi.advanceTimersByTime(RECUO_DO_LUGAR_MAX_MS + FOLGA_DO_RECUO_MS)
    expect(pedidos).toEqual(["dm"])
  })

  it("a second refusal inside the wait does not arm a second request", () => {
    recuo.aoRecibo("dm", 60_000)
    vi.advanceTimersByTime(30_000)
    recuo.aoRecibo("dm", 30_000)
    vi.advanceTimersByTime(10 * 60_000)
    expect(pedidos).toEqual(["dm"])
  })

  it("a request that was passed on arms nothing", () => {
    recuo.aoRecibo("dm", undefined)
    vi.advanceTimersByTime(60 * 60_000)
    expect(pedidos).toEqual([])
  })

  it("a channel that is not a pending seat is not asked again", () => {
    recuo.aoRecibo("sala", 1_000)
    vi.advanceTimersByTime(60_000)
    expect(pedidos).toEqual([])
  })

  it("a seat that arrived during the wait is not asked for", () => {
    recuo.aoRecibo("dm", 60_000)
    pendentes.delete("dm")
    vi.advanceTimersByTime(2 * 60_000)
    expect(pedidos).toEqual([])
  })

  it("refused every time (a device with no key package): a few timed requests, then it stops", () => {
    for (let i = 0; i < RECUOS_SEGUIDOS + 3; i++) {
      recuo.aoRecibo("dm", 60_000)
      vi.advanceTimersByTime(60_000 + FOLGA_DO_RECUO_MS)
    }
    expect(pedidos).toHaveLength(RECUOS_SEGUIDOS)
  })

  it("a request passed on starts the count again", () => {
    for (let i = 0; i < RECUOS_SEGUIDOS; i++) {
      recuo.aoRecibo("dm", 60_000)
      vi.advanceTimersByTime(60_000 + FOLGA_DO_RECUO_MS)
    }
    recuo.aoRecibo("dm", undefined)
    recuo.aoRecibo("dm", 60_000)
    vi.advanceTimersByTime(60_000 + FOLGA_DO_RECUO_MS)
    expect(pedidos).toHaveLength(RECUOS_SEGUIDOS + 1)
  })

  it("largar stops the timers", () => {
    recuo.aoRecibo("dm", 60_000)
    recuo.largar()
    vi.advanceTimersByTime(10 * 60_000)
    expect(pedidos).toEqual([])
  })
})
