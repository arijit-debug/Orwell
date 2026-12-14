import { describe, expect, it } from "vitest"
import { ehSalaDeVagas, LAYOUT_DE_VAGAS } from "./oficial.js"

/**
 * The volunteer roles room (1.4.13) is known by its layout, chosen in New room,
 * or by its name, like the release notes room. The channel check is the
 * caller's (`ehCanalOficial`); this only reads the room.
 */
describe("ehSalaDeVagas", () => {
  it('aceita o layout "vagas" numa sala de texto, seja qual for o nome', () => {
    expect(ehSalaDeVagas({ kind: "text", name: "Volunteers", layout: LAYOUT_DE_VAGAS })).toBe(true)
    expect(LAYOUT_DE_VAGAS).toBe("vagas")
  })

  it('aceita "Join us", com espaço ou hífen, em qualquer caixa', () => {
    for (const name of ["Join us", "join us", "JOIN  US", "join-us", " Join us "]) {
      expect(ehSalaDeVagas({ kind: "text", name }), name).toBe(true)
    }
  })

  it("recusa uma sala de voz com o mesmo nome ou layout", () => {
    expect(ehSalaDeVagas({ kind: "voice", name: "Join us" })).toBe(false)
    expect(ehSalaDeVagas({ kind: "voice", name: "x", layout: "vagas" })).toBe(false)
  })

  it("recusa outros nomes e outros layouts", () => {
    for (const name of ["join", "us", "joinus", "release notes", "geral"]) {
      expect(ehSalaDeVagas({ kind: "text", name }), name).toBe(false)
    }
    expect(ehSalaDeVagas({ kind: "text", name: "x", layout: "polls" })).toBe(false)
  })
})
