import { describe, expect, it } from "vitest"
import { avisoDaNovaVotacao, regraDaIdadeNoCanal } from "./idadeParaVotar.js"
import { strings } from "../strings.js"

/**
 * The 5-day rule for votes (17/11/2026) only in the official public community (1.4.13).
 * A founder's first poll in a private community ended with zero votes: the founder and the
 * members invited by link were all younger than 5 days.
 */

const OFICIAL = "!orwell:casa.pt"
const PRIVADA = "!oficina:casa.pt"

describe("the account-age rule for votes (1.4.13)", () => {
  it("applies in the official community only", () => {
    expect(regraDaIdadeNoCanal(OFICIAL, OFICIAL)).toBe(true)
    expect(regraDaIdadeNoCanal(PRIVADA, OFICIAL)).toBe(false)
    expect(regraDaIdadeNoCanal(PRIVADA, null)).toBe(false)
    expect(regraDaIdadeNoCanal(null, OFICIAL)).toBe(false)
  })
})

describe("the New poll warning (1.4.13; 1.4.16, F21)", () => {
  it("in a private community: no warning", () => {
    expect(avisoDaNovaVotacao({ oficial: false })).toBeNull()
  })

  it("the sheet of a new account is the same as an old account's: no line about its own vote", () => {
    // "Nunca aparece a quem não bateu no limite": a new account learns it cannot vote yet only
    // when it taps an option (context 6), never while it creates the poll.
    // The account's age is no longer an input: the sheet cannot differ by it.
    expect(avisoDaNovaVotacao({ oficial: true })).toBe(strings.votacao.avisoContasNovas)
  })
})
