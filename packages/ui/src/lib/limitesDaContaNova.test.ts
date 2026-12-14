import { afterEach, describe, expect, it } from "vitest"
import { definirLingua } from "../strings.js"
import { limitesDaContaNova } from "./limitesDaContaNova.js"

/**
 * "Some features open in 24 h" named nothing (1.4.13, Reddit feedback). The notice now
 * lists each limit of a new account, and when it ends, as a relative time.
 */

const HORA = 60 * 60 * 1000
const criadaEm = Date.UTC(2026, 11, 14, 10)
const conta = { ate24h: criadaEm + 24 * HORA, ate72h: criadaEm + 72 * HORA, intervaloAte24hS: 30, intervaloAte72hS: 10 }

afterEach(() => definirLingua("pt"))

describe("the limits of a new account, named (1.4.13)", () => {
  it("in English, first day: every limit, with when it ends", () => {
    definirLingua("en")
    const linhas = limitesDaContaNova(conta, criadaEm + HORA)
    expect(linhas).toEqual([
      "Images, files and GIFs in the official community: you can send them in 23 hours.",
      "Links in the official community show as plain text for 23 hours.",
      "Messages in the official community: 1 every 30 seconds for 23 hours, then 1 every 10 seconds for another 2 days.",
      "Messages to a person who is not your friend: send a friend request first. This ends in 3 days.",
      "Friend requests, invites and new conversations: a few each day. This ends in 3 days.",
      "New communities and rooms: fewer than usual. This ends in 3 days.",
      "Votes in polls of the official community: you can vote in 5 days.",
    ])
  })

  it("in Portuguese, the group is a \"comunidade\"", () => {
    definirLingua("pt")
    const linhas = limitesDaContaNova(conta, criadaEm + HORA)
    expect(linhas[0]).toBe("Imagens, ficheiros e GIFs na comunidade oficial: podes enviá-los daqui a 23 horas.")
    expect(linhas.every((linha) => !/\bcanal\b/i.test(linha))).toBe(true)
    expect(linhas.at(-1)).toBe("Votos nas votações da comunidade oficial: podes votar daqui a 5 dias.")
  })

  it("after the first day only the 72-hour limits and the vote stay", () => {
    definirLingua("en")
    const linhas = limitesDaContaNova(conta, criadaEm + 30 * HORA)
    expect(linhas).toEqual([
      "Messages in the official community: 1 every 10 seconds for 2 days.",
      "Messages to a person who is not your friend: send a friend request first. This ends in 2 days.",
      "Friend requests, invites and new conversations: a few each day. This ends in 2 days.",
      "New communities and rooms: fewer than usual. This ends in 2 days.",
      "Votes in polls of the official community: you can vote in 4 days.",
    ])
  })

  it("one hour left says 1 hour; nothing left says nothing; straight quotes only", () => {
    definirLingua("en")
    expect(limitesDaContaNova(conta, conta.ate24h - 30 * 60 * 1000)[0]).toContain("in 1 hour.")
    expect(limitesDaContaNova(conta, criadaEm + 6 * 24 * HORA)).toEqual([])
    for (const lingua of ["en", "pt"] as const) {
      definirLingua(lingua)
      for (const linha of limitesDaContaNova(conta, criadaEm + HORA)) expect(linha).not.toMatch(/[«»“”‘’]/)
    }
  })
})
