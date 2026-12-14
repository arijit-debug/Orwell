import { describe, expect, it } from "vitest"
import {
  chaveDaComunidade,
  moverParaAntes,
  moverParaOLugarDe,
  moverUmLugar,
  ordenarComunidades,
  valorDaOrdem,
} from "./ordemDasComunidades.js"

const canal = (letra: string): string => `!${letra.repeat(40)}:orwell.pt`
const A = canal("a")
const B = canal("b")
const C = canal("c")
const D = canal("d")

describe("the order of the communities (1.4.6)", () => {
  it("with no order stored, the core's order", () => {
    expect(ordenarComunidades([A, B, C], undefined)).toEqual([A, B, C])
    expect(ordenarComunidades([A, B, C], "")).toEqual([A, B, C])
  })

  it("a stored order wins; communities not in it come after, in the core's order", () => {
    const valor = valorDaOrdem([C, A])
    expect(ordenarComunidades([A, B, C, D], valor)).toEqual([C, A, B, D])
  })

  it("a community that left is ignored", () => {
    expect(ordenarComunidades([A, B], valorDaOrdem([C, B, A]))).toEqual([B, A])
  })

  it("an opaque address keeps 13 characters; other forms stay whole", () => {
    expect(chaveDaComunidade(A)).toBe(`!${"a".repeat(12)}`)
    expect(chaveDaComunidade("!forum-velho:orwell.pt")).toBe("!forum-velho:orwell.pt")
  })

  it("the value never passes the preference's cap", () => {
    const muitas = Array.from({ length: 400 }, (_, i) => `!${i.toString(32).padStart(40, "a").replace(/[^a-z2-7]/g, "a")}${i}:x`)
    expect(valorDaOrdem(muitas).length).toBeLessThanOrEqual(2_000)
  })

  it("drag: before another, or to the end", () => {
    expect(moverParaAntes([A, B, C], C, A)).toEqual([C, A, B])
    expect(moverParaAntes([A, B, C], A, null)).toEqual([B, C, A])
    expect(moverParaAntes([A, B, C], A, A)).toEqual([A, B, C])
  })

  it("move up and down; nothing at the ends", () => {
    expect(moverUmLugar([A, B, C], B, -1)).toEqual([B, A, C])
    expect(moverUmLugar([A, B, C], B, 1)).toEqual([A, C, B])
    expect(moverUmLugar([A, B, C], A, -1)).toEqual([A, B, C])
    expect(moverUmLugar([A, B, C], C, 1)).toEqual([A, B, C])
  })

  it("dropped on another: after it going down, before it going up", () => {
    expect(moverParaOLugarDe([A, B, C, D], A, C)).toEqual([B, C, A, D])
    expect(moverParaOLugarDe([A, B, C, D], A, D)).toEqual([B, C, D, A])
    expect(moverParaOLugarDe([A, B, C, D], D, B)).toEqual([A, D, B, C])
  })

  it("with no order stored, the official community comes first (1.4.13)", () => {
    expect(ordenarComunidades([A, B, C], undefined, C)).toEqual([C, A, B])
    expect(ordenarComunidades([A, B, C], "", B)).toEqual([B, A, C])
  })

  it("the official community the account is not in changes nothing", () => {
    expect(ordenarComunidades([A, B], undefined, D)).toEqual([A, B])
    expect(ordenarComunidades([A, B], undefined, null)).toEqual([A, B])
  })

  it("once the person reordered the rail, the person's order wins, the official community included", () => {
    expect(ordenarComunidades([A, B, C], valorDaOrdem([A, C, B]), C)).toEqual([A, C, B])
    // An order stored before the official community was joined: it comes after the listed ones.
    expect(ordenarComunidades([A, B, C], valorDaOrdem([B, A]), C)).toEqual([B, A, C])
  })
})
