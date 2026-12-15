import { describe, expect, it } from "vitest"
import { drawingRatio, makeFlakes, REDUCED_MOTION_FLAKES, REDUCED_MOTION_SPEED, snowColours, snowSettings, stepFlakes } from "./snow.js"

describe("snowSettings: reduced motion is slower, never still", () => {
  it("full motion runs at full speed with every flake", () => {
    expect(snowSettings(false, 60)).toEqual({ speed: 1, count: 60 })
  })

  it("reduced motion is slower and has fewer flakes, but neither is zero", () => {
    const reduced = snowSettings(true, 60)
    expect(reduced.speed).toBe(REDUCED_MOTION_SPEED)
    expect(reduced.speed).toBeGreaterThan(0)
    expect(reduced.speed).toBeLessThan(1)
    expect(reduced.count).toBe(Math.round(60 * REDUCED_MOTION_FLAKES))
    expect(reduced.count).toBeGreaterThan(0)
    expect(reduced.count).toBeLessThan(60)
  })

  it("even a tiny cap keeps at least one flake", () => {
    expect(snowSettings(true, 1).count).toBe(1)
  })
})

describe("stepFlakes", () => {
  const fixed = (): number => 0.5

  it("flakes fall with time, and slower under reduced motion", () => {
    const full = makeFlakes(5, { random: fixed })
    const slow = makeFlakes(5, { random: fixed })
    const start = full[0]?.y ?? 0
    stepFlakes(full, 1, snowSettings(false, 5).speed, true)
    stepFlakes(slow, 1, snowSettings(true, 5).speed, true)
    const fell = (full[0]?.y ?? 0) - start
    const fellSlow = (slow[0]?.y ?? 0) - start
    expect(fell).toBeGreaterThan(0)
    expect(fellSlow).toBeGreaterThan(0)
    expect(fellSlow).toBeCloseTo(fell * REDUCED_MOTION_SPEED, 6)
  })

  it("an endless snowfall wraps a flake back to the top", () => {
    const flakes = makeFlakes(1, { random: fixed })
    const flake = flakes[0]
    if (!flake) throw new Error("no flake")
    flake.y = 1.04
    stepFlakes(flakes, 0.001, 1, true)
    expect(flake.y).toBeLessThan(0)
  })

  it("a burst lets flakes fall out and does not wrap them", () => {
    const flakes = makeFlakes(1, { random: fixed })
    const flake = flakes[0]
    if (!flake) throw new Error("no flake")
    flake.y = 1.04
    stepFlakes(flakes, 0.001, 1, false)
    expect(flake.y).toBeGreaterThan(1)
  })

  it("makeFlakes caps nothing by itself and starts flakes in the band asked for", () => {
    const flakes = makeFlakes(40, { top: -0.5, bottom: 0.5 })
    expect(flakes).toHaveLength(40)
    for (const f of flakes) {
      expect(f.y).toBeGreaterThanOrEqual(-0.5)
      expect(f.y).toBeLessThanOrEqual(0.5)
      expect(f.v).toBeGreaterThan(0)
    }
  })
})

describe("drawingRatio: devicePixelRatio, used sensibly", () => {
  it("never above 2", () => {
    expect(drawingRatio(3, 400, 800)).toBe(2)
  })

  it("never below 1", () => {
    expect(drawingRatio(0.5, 400, 800)).toBe(1)
  })

  it("a huge canvas gives up resolution before it gives up frames", () => {
    expect(drawingRatio(2, 3840, 2160)).toBeLessThan(2)
    expect(drawingRatio(2, 3840, 2160)).toBeGreaterThanOrEqual(1)
  })
})

describe("snowColours: readable in the dark, light and Aurora themes", () => {
  it("white flakes on a dark background (Dark, Aurora)", () => {
    expect(snowColours("rgb(23, 24, 27)").light).toBe(false)
    expect(snowColours("rgb(8, 12, 26)").light).toBe(false)
  })

  it("darker flakes on a light background (Light)", () => {
    const light = snowColours("rgb(227, 229, 232)")
    expect(light.light).toBe(true)
    expect(light.flake).not.toBe(snowColours("rgb(23, 24, 27)").flake)
  })

  it("an unreadable or transparent colour counts as dark", () => {
    expect(snowColours("rgba(0, 0, 0, 0)").light).toBe(false)
    expect(snowColours("").light).toBe(false)
  })
})
