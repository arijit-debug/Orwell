import { describe, expect, it } from "vitest"
import { IDADE_PARA_VOTAR_MS } from "@enclave/protocol"
import { avisoDaNovaVotacao, regraDaIdadeNoCanal } from "./idadeParaVotar.js"
import { strings } from "../strings.js"

/**
 * The 5-day rule for votes (17/11/2026) only in the official public community (1.4.13).
 * A founder's first poll in a private community ended with zero votes: the founder and the
 * members invited by link were all younger than 5 days.
 */

const OFICIAL = "!orwell:casa.pt"
const PRIVADA = "!oficina:casa.pt"
const DIA = 24 * 60 * 60 * 1000

describe("the account-age rule for votes (1.4.13)", () => {
  it("applies in the official community only", () => {
    expect(regraDaIdadeNoCanal(OFICIAL, OFICIAL)).toBe(true)
    expect(regraDaIdadeNoCanal(PRIVADA, OFICIAL)).toBe(false)
    expect(regraDaIdadeNoCanal(PRIVADA, null)).toBe(false)
    expect(regraDaIdadeNoCanal(null, OFICIAL)).toBe(false)
  })
})

describe("the New poll warning (1.4.13)", () => {
  const agora = Date.UTC(2026, 11, 14, 12)
  const nova = agora - DIA

  it("in a private community: no warning, whatever the age", () => {
    expect(avisoDaNovaVotacao({ oficial: false, criadaEm: nova, fechoEm: agora + DIA, agora })).toBeNull()
  })

  it("in the official community, a young account and a poll that closes before it can vote: the warning says when", () => {
    const aviso = avisoDaNovaVotacao({ oficial: true, criadaEm: nova, fechoEm: agora + DIA, agora })
    expect(aviso).toBe(strings.votacao.avisoNaoPodesVotar(strings.contaNova.limites.dias(4)))
  })

  it("a poll that closes after the account can vote, or with no deadline: only the general line", () => {
    expect(avisoDaNovaVotacao({ oficial: true, criadaEm: nova, fechoEm: nova + IDADE_PARA_VOTAR_MS + DIA, agora })).toBe(strings.votacao.avisoContasNovas)
    expect(avisoDaNovaVotacao({ oficial: true, criadaEm: nova, fechoEm: null, agora })).toBe(strings.votacao.avisoContasNovas)
  })

  it("an old account in the official community: the general line, newer members cannot vote", () => {
    expect(avisoDaNovaVotacao({ oficial: true, criadaEm: agora - 30 * DIA, fechoEm: agora + DIA, agora })).toBe(strings.votacao.avisoContasNovas)
    expect(avisoDaNovaVotacao({ oficial: true, criadaEm: null, fechoEm: agora + DIA, agora })).toBe(strings.votacao.avisoContasNovas)
  })
})
