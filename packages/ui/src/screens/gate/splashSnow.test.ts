import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { setSeasonalTouches } from "../../lib/seasonal.js"
import { REDUCED_MOTION_SPEED, type SnowEnvironment } from "../../lib/snow.js"
import { aberturaDesmontou, aberturaMontou, DICA_EXTRA_MS, esquecerAbertura, MINIMO_VISIVEL_MS, SAIDA_MS } from "./abertura-viva.js"
import { splashSnow, setSplashSnowEnvironment } from "./splashSnow.js"

/**
 * Snow on the opening screen (1.4.14, item A).
 *
 * jsdom has no 2D canvas and no Web Animations, so both are faked here: a
 * context that draws nothing, frames that run when the test says, and the
 * `getAnimations` that `abertura-viva.ts` reads to know it is in a browser.
 */
let frames: Map<number, () => void>
let nextFrame: number
let reduced: boolean
let drawn: number

function fakeContext(): CanvasRenderingContext2D {
  return new Proxy(
    {},
    {
      get: (_target, key) => (key === "fill" ? () => (drawn += 1) : () => {}),
      set: () => true,
    },
  ) as CanvasRenderingContext2D
}

const environment: SnowEnvironment = {
  supported: () => true,
  context: () => fakeContext(),
  requestFrame: (callback) => {
    nextFrame += 1
    frames.set(nextFrame, callback)
    return nextFrame
  },
  cancelFrame: (handle) => {
    frames.delete(handle)
  },
  now: () => Date.now(),
  reducedMotion: () => reduced,
  pixelRatio: () => 2,
}

/** Runs the frames that are waiting now (the ones they ask for wait for the next call). */
function runFrames(): void {
  const waiting = [...frames.values()]
  frames.clear()
  for (const frame of waiting) frame()
}

function splash(): HTMLElement {
  const gate = document.createElement("div")
  gate.className = "gate"
  gate.innerHTML =
    '<div class="abertura"><div class="abertura-sinal"><svg class="abertura-marca"></svg></div><div class="abertura-dica"><p class="abertura-texto">tip</p></div></div>'
  return gate
}

const afterCommit = (): Promise<void> => Promise.resolve()

beforeEach(() => {
  vi.useFakeTimers()
  localStorage.clear()
  vi.setSystemTime(new Date(2026, 11, 20, 18, 0))
  frames = new Map()
  nextFrame = 0
  reduced = false
  drawn = 0
  vi.stubGlobal("matchMedia", (query: string) => ({ matches: reduced && query.includes("reduce") }))
  Element.prototype.getAnimations = function () {
    return [] as Animation[]
  }
  setSplashSnowEnvironment(environment)
})

afterEach(() => {
  esquecerAbertura()
  setSplashSnowEnvironment(null)
  delete (Element.prototype as { getAnimations?: unknown }).getAnimations
  document.body.innerHTML = ""
  vi.unstubAllGlobals()
  vi.useRealTimers()
})

describe("snow on the opening screen", () => {
  it("snows while the opening shows, in the season", () => {
    const gate = document.body.appendChild(splash())
    aberturaMontou(gate)
    const canvas = splashSnow()?.canvas
    expect(canvas?.isConnected).toBe(true)
    expect(splashSnow()?.running).toBe(true)
    vi.advanceTimersByTime(16)
    runFrames()
    expect(drawn).toBe(1)
    expect(splashSnow()?.running).toBe(true)
  })

  it("is decoration only: hidden from screen readers, takes no pointer, fixed over the page", () => {
    const gate = document.body.appendChild(splash())
    aberturaMontou(gate)
    const canvas = splashSnow()?.canvas
    expect(canvas?.getAttribute("aria-hidden")).toBe("true")
    expect(canvas?.style.pointerEvents).toBe("none")
    expect(canvas?.style.position).toBe("fixed")
    expect(canvas?.tabIndex).toBe(-1)
    expect(canvas?.getAttribute("role")).toBeNull()
  })

  it("nothing shows outside the season", () => {
    vi.setSystemTime(new Date(2026, 11, 14, 23, 59, 59, 999))
    const gate = document.body.appendChild(splash())
    aberturaMontou(gate)
    expect(splashSnow()).toBeNull()
    expect(document.querySelector("canvas")).toBeNull()
  })

  it("nothing shows when the Seasonal touches setting is off on this device", () => {
    setSeasonalTouches(false)
    const gate = document.body.appendChild(splash())
    aberturaMontou(gate)
    expect(splashSnow()).toBeNull()
    expect(document.querySelector("canvas")).toBeNull()
  })

  it("nothing shows where the page cannot draw (jsdom and the like)", () => {
    setSplashSnowEnvironment({ ...environment, supported: () => false })
    const gate = document.body.appendChild(splash())
    aberturaMontou(gate)
    expect(splashSnow()).toBeNull()
    expect(document.querySelector("canvas")).toBeNull()
  })

  it("keeps the same flakes when one splash takes the place of another", async () => {
    const first = document.body.appendChild(splash())
    aberturaMontou(first)
    const snowfall = splashSnow()
    // The gate's splash leaves and the app's comes in, in the same commit.
    aberturaDesmontou(first)
    first.remove()
    const second = document.body.appendChild(splash())
    aberturaMontou(second)
    await afterCommit()
    expect(splashSnow()).toBe(snowfall)
    expect(snowfall?.running).toBe(true)
  })

  it("stops when loading ends: it follows the exit copy, and goes with it", async () => {
    const gate = document.body.appendChild(splash())
    aberturaMontou(gate)
    const snowfall = splashSnow()
    aberturaDesmontou(gate)
    gate.remove()
    await afterCommit()
    // The exit copy holds the opening on screen for its last moments: the snow stays on it.
    const veil = document.querySelector(".abertura-veu")
    expect(veil).not.toBeNull()
    expect(snowfall?.canvas.parentElement).toBe(veil)
    expect(snowfall?.running).toBe(true)
    vi.advanceTimersByTime(MINIMO_VISIVEL_MS + DICA_EXTRA_MS + SAIDA_MS + 10)
    expect(document.querySelector(".abertura-veu")).toBeNull()
    expect(snowfall?.running).toBe(false)
    expect(snowfall?.canvas.isConnected).toBe(false)
    expect(splashSnow()).toBeNull()
    expect(frames.size).toBe(0)
  })

  it("pauses while the page is hidden, and resumes when it comes back", () => {
    const gate = document.body.appendChild(splash())
    aberturaMontou(gate)
    const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden")
    document.dispatchEvent(new Event("visibilitychange"))
    expect(splashSnow()?.running).toBe(false)
    expect(frames.size).toBe(0)
    visibility.mockReturnValue("visible")
    document.dispatchEvent(new Event("visibilitychange"))
    expect(splashSnow()?.running).toBe(true)
  })

  it("reduced motion: slower and fewer flakes, never still", () => {
    reduced = true
    const gate = document.body.appendChild(splash())
    aberturaMontou(gate)
    const slow = splashSnow()
    expect(slow?.speed).toBe(REDUCED_MOTION_SPEED)
    expect(slow?.speed).toBeGreaterThan(0)
    const slowFlakes = slow?.flakes.length ?? 0
    esquecerAbertura()
    reduced = false
    aberturaMontou(document.body.appendChild(splash()))
    const full = splashSnow()
    expect(full?.speed).toBe(1)
    expect(slowFlakes).toBeGreaterThan(0)
    expect(slowFlakes).toBeLessThan(full?.flakes.length ?? 0)
  })

  /*
    1.4.16 F18: the snow that sat on the top bar of the Orwell mark is gone. It
    did not follow the mark's animation. The falling snow stays, with the same
    life cycle. The mark gets a real size here, so the old cap would draw.
  */
  it("in the season, the opening has the falling snow and no snow sits on the mark", () => {
    const gate = document.body.appendChild(splash())
    const mark = gate.querySelector(".abertura-marca") as Element
    mark.getBoundingClientRect = () => ({ left: 147, top: 300, width: 96, height: 96, right: 243, bottom: 396, x: 147, y: 300, toJSON: () => ({}) }) as DOMRect
    aberturaMontou(gate)
    expect(splashSnow()?.running).toBe(true)
    for (let frame = 0; frame < 5; frame++) {
      drawn = 0
      vi.advanceTimersByTime(16)
      runFrames()
      // One fill per frame: the flakes. Before 1.4.16 the cap on the mark added two (its edge, then the white).
      expect(drawn).toBe(1)
    }
    expect(splashSnow()?.flakes.length).toBeGreaterThan(0)
  })

  it("the mark of the exit copy gets no snow either, while the falling snow goes on over it", async () => {
    const gate = document.body.appendChild(splash())
    aberturaMontou(gate)
    aberturaDesmontou(gate)
    gate.remove()
    await afterCommit()
    for (const mark of document.querySelectorAll(".abertura-veu .abertura-marca")) {
      mark.getBoundingClientRect = () => ({ left: 147, top: 300, width: 96, height: 96, right: 243, bottom: 396, x: 147, y: 300, toJSON: () => ({}) }) as DOMRect
    }
    drawn = 0
    vi.advanceTimersByTime(16)
    runFrames()
    expect(splashSnow()?.running).toBe(true)
    expect(drawn).toBe(1)
  })

  it("reduced motion: the flakes still fall from frame to frame", () => {
    reduced = true
    aberturaMontou(document.body.appendChild(splash()))
    const snowfall = splashSnow()
    const before = snowfall?.flakes.map((f) => f.y) ?? []
    vi.advanceTimersByTime(50)
    runFrames()
    const after = snowfall?.flakes.map((f) => f.y) ?? []
    expect(after.length).toBe(before.length)
    expect(after.some((y, i) => y !== before[i])).toBe(true)
  })
})
