import { describe, expect, it } from "vitest"
import { lerZoomGuardado, escreverZoom, NIVEL_MAXIMO, NIVEL_MINIMO, proximoNivel } from "./zoom.js"

/** The desktop zoom (1.4.16, F12): Mod and +, -, 0. Pure: the key and the level in, the new level out. */
const tecla = (key: string, mod = true): { key: string; control: boolean; meta: boolean; alt: boolean; type: string } => ({
  key,
  control: mod,
  meta: false,
  alt: false,
  type: "keyDown",
})

describe("zoom: the key and the level", () => {
  it("plus and equals go up, minus goes down, zero resets", () => {
    expect(proximoNivel(tecla("+"), 0, "win32")).toBe(0.5)
    expect(proximoNivel(tecla("="), 0.5, "win32")).toBe(1)
    expect(proximoNivel(tecla("-"), 1, "win32")).toBe(0.5)
    expect(proximoNivel(tecla("0"), 2.5, "win32")).toBe(0)
    // On a Mac, Mod is Command.
    expect(proximoNivel({ ...tecla("+", false), meta: true }, 0, "darwin")).toBe(0.5)
  })

  it("clamped at the two ends", () => {
    expect(NIVEL_MINIMO).toBe(-2)
    expect(NIVEL_MAXIMO).toBe(4)
    expect(proximoNivel(tecla("+"), 4, "win32")).toBeNull()
    expect(proximoNivel(tecla("-"), -2, "win32")).toBeNull()
    expect(proximoNivel(tecla("+"), 3.8, "win32")).toBe(4)
  })

  it("without Mod, nothing", () => {
    expect(proximoNivel(tecla("+", false), 0, "win32")).toBeNull()
    // Ctrl on a Mac is not Mod.
    expect(proximoNivel(tecla("+"), 0, "darwin")).toBeNull()
    // Alt with it is another shortcut.
    expect(proximoNivel({ ...tecla("+"), alt: true }, 0, "win32")).toBeNull()
    // Key up does nothing.
    expect(proximoNivel({ ...tecla("+"), type: "keyUp" }, 0, "win32")).toBeNull()
  })

  it("a key that is not a zoom key gives nothing", () => {
    expect(proximoNivel(tecla("k"), 0, "win32")).toBeNull()
    expect(proximoNivel(tecla("1"), 0, "win32")).toBeNull()
  })

  it("the stored level is read back, and junk or out of range is 0", () => {
    expect(lerZoomGuardado(escreverZoom(1.5))).toBe(1.5)
    expect(lerZoomGuardado(null)).toBe(0)
    expect(lerZoomGuardado("{")).toBe(0)
    expect(lerZoomGuardado(JSON.stringify({ nivel: 9 }))).toBe(0)
    expect(lerZoomGuardado(JSON.stringify({ nivel: 0.3 }))).toBe(0)
  })
})
