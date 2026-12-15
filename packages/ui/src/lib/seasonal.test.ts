import { describe, expect, it } from "vitest"
import {
  epocaDeInverno,
  hasSeasonalGreeting,
  SEASONAL_TOUCHES_KEY,
  seasonalSnowAllowed,
  seasonalTouchesOn,
  setSeasonalTouches,
  SNOW_ROOM_COOLDOWN_MS,
  SnowGate,
} from "./seasonal.js"

/** A local date: month is 1-based here, to read like a calendar. */
function local(year: number, month: number, day: number, hours = 0, minutes = 0, seconds = 0, ms = 0): Date {
  return new Date(year, month - 1, day, hours, minutes, seconds, ms)
}

describe("epocaDeInverno: 15 December 00:00 to 6 January 23:59, local time", () => {
  it("opens at 15 December 00:00 and not a millisecond before", () => {
    expect(epocaDeInverno(local(2026, 12, 14, 23, 59, 59, 999))).toBe(false)
    expect(epocaDeInverno(local(2026, 12, 15, 0, 0, 0, 0))).toBe(true)
  })

  it("holds across the year boundary", () => {
    expect(epocaDeInverno(local(2026, 12, 20))).toBe(true)
    expect(epocaDeInverno(local(2026, 12, 31, 23, 59, 59, 999))).toBe(true)
    expect(epocaDeInverno(local(2027, 1, 1, 0, 0, 0, 0))).toBe(true)
    expect(epocaDeInverno(local(2027, 1, 3, 12))).toBe(true)
  })

  it("closes after 6 January 23:59", () => {
    expect(epocaDeInverno(local(2027, 1, 6, 23, 59, 59, 999))).toBe(true)
    expect(epocaDeInverno(local(2027, 1, 7, 0, 0, 0, 0))).toBe(false)
  })

  it("is shut for the rest of the year, every year", () => {
    for (const d of [local(2026, 11, 30), local(2027, 2, 1), local(2027, 6, 15), local(2027, 12, 1), local(2030, 12, 14)]) {
      expect(epocaDeInverno(d)).toBe(false)
    }
    expect(epocaDeInverno(local(2030, 12, 15))).toBe(true)
    expect(epocaDeInverno(local(2031, 1, 6))).toBe(true)
  })

  it("an invalid date is outside the window", () => {
    expect(epocaDeInverno(new Date(Number.NaN))).toBe(false)
  })
})

describe("hasSeasonalGreeting: whole phrases, any case, any accents", () => {
  it.each([
    "Merry Christmas!",
    "merry christmas everyone",
    "MERRY   CHRISTMAS",
    "Happy holidays 🎄",
    "Season's greetings",
    "Season’s greetings from Lisbon",
    "seasons greetings",
    "Feliz Natal",
    "Feliz Natal!!!",
    "Boas festas a todos ✨",
    "BOAS FESTAS",
    "boas\nfestas",
    "boas festas",
    "**Boas festas**",
    "Bóas féstas",
    "Wesołych Świąt",
    "WESOŁYCH ŚWIĄT!",
    "wesolych swiat",
    "Olá! Boas festas, até já.",
  ])("matches %j", (text) => {
    expect(hasSeasonalGreeting(text)).toBe(true)
  })

  it.each([
    "natal",
    "Natal",
    "a taxa de natalidade",
    "feliz natalidade",
    "boas festasXYZ",
    "XYZboas festas",
    "boas festa",
    "boasfestas",
    "merry",
    "christmas",
    "happy holiday",
    "unhappy holidays",
    "happy holidaysfrom",
    "festas",
    "",
  ])("does not match %j", (text) => {
    expect(hasSeasonalGreeting(text)).toBe(false)
  })

  it("does not match a missing body", () => {
    expect(hasSeasonalGreeting(undefined)).toBe(false)
  })
})

describe("SnowGate: once per message, once every 30 s per room", () => {
  it("plays once per message", () => {
    const gate = new SnowGate()
    expect(gate.claim("room-a", "m1", 1_000)).toBe(true)
    expect(gate.claim("room-a", "m1", 1_000 + SNOW_ROOM_COOLDOWN_MS * 10)).toBe(false)
  })

  it("plays at most once every 30 s in the same room", () => {
    const gate = new SnowGate()
    expect(gate.claim("room-a", "m1", 0)).toBe(true)
    expect(gate.claim("room-a", "m2", SNOW_ROOM_COOLDOWN_MS - 1)).toBe(false)
    expect(gate.claim("room-a", "m3", SNOW_ROOM_COOLDOWN_MS)).toBe(true)
  })

  it("a message held back by the cooldown never plays later", () => {
    const gate = new SnowGate()
    gate.claim("room-a", "m1", 0)
    expect(gate.claim("room-a", "m2", 10)).toBe(false)
    expect(gate.claim("room-a", "m2", SNOW_ROOM_COOLDOWN_MS * 2)).toBe(false)
  })

  it("rooms have their own cooldown", () => {
    const gate = new SnowGate()
    expect(gate.claim("room-a", "m1", 0)).toBe(true)
    expect(gate.claim("room-b", "m2", 5)).toBe(true)
  })

  it("the memory of played messages is bounded", () => {
    const gate = new SnowGate(SNOW_ROOM_COOLDOWN_MS, 3)
    for (let i = 0; i < 10; i++) gate.claim(`room-${i}`, `m${i}`, 0)
    expect(gate.size).toBeLessThanOrEqual(3)
  })
})

describe("the seasonal touches setting: per device, on by default", () => {
  function memoryStorage(): Storage {
    const map = new Map<string, string>()
    return {
      getItem: (k) => map.get(k) ?? null,
      setItem: (k, v) => void map.set(k, v),
      removeItem: (k) => void map.delete(k),
      clear: () => map.clear(),
      key: (i) => [...map.keys()][i] ?? null,
      get length() {
        return map.size
      },
    }
  }

  it("is on when nothing was ever stored", () => {
    expect(seasonalTouchesOn(memoryStorage())).toBe(true)
  })

  it("turns off and back on, in this device's storage only", () => {
    const storage = memoryStorage()
    setSeasonalTouches(false, storage)
    expect(seasonalTouchesOn(storage)).toBe(false)
    expect(storage.getItem(SEASONAL_TOUCHES_KEY)).toBe("off")
    setSeasonalTouches(true, storage)
    expect(seasonalTouchesOn(storage)).toBe(true)
  })

  it("a storage that throws (private mode, blocked site data) counts as on", () => {
    const broken = {
      getItem: () => {
        throw new Error("blocked")
      },
    } as unknown as Storage
    expect(seasonalTouchesOn(broken)).toBe(true)
  })

  it("seasonalSnowAllowed: only in the window, and only when the setting is on", () => {
    const storage = memoryStorage()
    expect(seasonalSnowAllowed(local(2026, 12, 20), storage)).toBe(true)
    expect(seasonalSnowAllowed(local(2026, 12, 1), storage)).toBe(false)
    setSeasonalTouches(false, storage)
    expect(seasonalSnowAllowed(local(2026, 12, 20), storage)).toBe(false)
  })
})
