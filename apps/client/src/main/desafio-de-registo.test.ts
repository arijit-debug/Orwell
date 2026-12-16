import { describe, expect, it } from "vitest"
import { servidorDoDesafio } from "./desafio-de-registo.js"

/**
 * 1.4.16 F10b: the window asks the challenge for a server before the account
 * exists. What crosses from the renderer is checked here: a server name, or
 * nothing (the account's own server, as before).
 */
describe("the server of the registration challenge, from the window", () => {
  it("nothing: the account's own server, as before", () => {
    expect(servidorDoDesafio(undefined)).toEqual({ ok: true, servidor: undefined })
  })

  it("a server name that parses goes on, in its normal form", () => {
    expect(servidorDoDesafio("orwell.pt")).toEqual({ ok: true, servidor: "orwell.pt" })
    expect(servidorDoDesafio("localhost:8448")).toEqual({ ok: true, servidor: "localhost:8448" })
  })

  it("anything else is refused, and no socket opens", () => {
    for (const lixo of [42, null, {}, "", "not a server/../x", "a".repeat(300), "https://orwell.pt/"]) {
      expect(servidorDoDesafio(lixo).ok, JSON.stringify(lixo)).toBe(false)
    }
  })
})
