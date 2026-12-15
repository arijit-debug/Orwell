import { describe, expect, it } from "vitest"
import { errosPl, pl } from "./linguas/pl.js"

/**
 * The hierarchy in Polish (1.4.14), locked by tests for the reason the
 * Portuguese one is (`terminologia.test.ts`).
 *
 * ```
 * Społeczność  ← the MLS group. `channel` in the code.
 *  └ Kategoria ← groups rooms.
 *     └ Pokój  ← text or voice. `room` in the code.
 * ```
 *
 * The risk in Polish has a name, and it is Discord: there "kanał" is the ROOM
 * (kanał tekstowy, kanał głosowy) and "serwer" the group. Either word for the
 * group would teach the wrong model to every Polish reader. So "kanał" does not
 * appear at all, except in the three error sentences about the technical
 * channel of a direct conversation or of the account, which are not a group.
 */

/** Every visible sentence, functions called on a sample, with its path. */
function frases(...catalogos: unknown[]): { caminho: string; frase: string }[] {
  const saida: { caminho: string; frase: string }[] = []
  const visitar = (valor: unknown, caminho: string): void => {
    if (typeof valor === "string") saida.push({ caminho, frase: valor })
    else if (typeof valor === "function") {
      for (const argumento of [" ", 0, 1, 2, 5, true, false]) {
        try {
          const feita: unknown = (valor as (...args: unknown[]) => unknown)(argumento, argumento, argumento)
          if (typeof feita === "string") saida.push({ caminho, frase: feita })
        } catch {
          // A function that requires a specific shape of argument.
        }
      }
    } else if (valor && typeof valor === "object") {
      for (const [chave, dentro] of Object.entries(valor)) visitar(dentro, caminho ? `${caminho}.${chave}` : chave)
    }
  }
  catalogos.forEach((catalogo, i) => visitar(catalogo, i === 0 ? "" : "erros"))
  return saida
}

const TODAS = frases(pl, errosPl)

/** The technical channel of a DM or of the account: the only place "kanał" is right. */
const KANAL_TECNICO = new Set([
  "erros.read mark channel is invalid",
  "erros.archive channel is invalid",
  "erros.account-channel-foreign",
])

describe("Polish terminology: the group is społeczność", () => {
  it('no sentence calls the community "kanał"', () => {
    const comKanal = TODAS.filter(({ caminho, frase }) => /\bkana(ł|ł[a-zęąó]+|l[a-zęąó]+)\b/i.test(frase) && !KANAL_TECNICO.has(caminho))
      .map(({ caminho, frase }) => `${caminho}: ${frase.slice(0, 80)}`)
    expect(comKanal, `"kanał" outside the technical channel:\n${comKanal.join("\n")}`).toEqual([])
  })

  it("the technical channel still says kanał, and only it does", () => {
    for (const chave of KANAL_TECNICO) {
      const frase = errosPl[chave.replace(/^erros\./, "")]
      expect(typeof frase === "string" ? frase : "", chave).toMatch(/kana/)
    }
  })

  it("leave, delete and properties belong to the społeczność", () => {
    expect(pl.menu?.leave).toBe("Opuść społeczność")
    expect(pl.menu?.remove).toBe("Usuń społeczność")
    expect(pl.roomProperties?.title).toBe("Właściwości społeczności")
  })

  it("what is created inside is a pokój, and the header `+` creates a społeczność", () => {
    expect(pl.newRoom?.title).toBe("Nowy pokój")
    expect(pl.newRoom?.created).toBe("Utworzono pokój.")
    expect(pl.sidebar?.newRoom).toBe("Nowy pokój")
    expect(pl.menu?.closeRoom).toBe("Zamknij pokój")
    expect(pl.sidebar?.createRoom).toBe("Utwórz społeczność")
  })

  it('no sentence calls what you join or create a "serwer"', () => {
    const doDiscord = TODAS.filter(({ frase }) => /\b(dołącz|utwórz|opuść|usuń|stwórz)\w*( do| z)?( tego| ten)? serwer/i.test(frase))
      .map(({ caminho, frase }) => `${caminho}: ${frase.slice(0, 80)}`)
    expect(doDiscord).toEqual([])
  })
})

describe("Polish terminology: the rest of the glossary", () => {
  it('the founder is "założyciel", never "właściciel"', () => {
    // The one owner that is right: a GitHub repository is "właściciel/nazwa" (the bot form).
    const repositorio = new Set(["marketplace.form.repo", "marketplace.problems.repos"])
    const dono = TODAS.filter(({ caminho, frase }) => /właściciel/i.test(frase) && !repositorio.has(caminho)).map(({ caminho }) => caminho)
    expect(dono).toEqual([])
  })

  it('"ty" is lower case in the middle of a sentence', () => {
    // Polish letters keep a capital "Ty" only in formal letters; an app speaks informally.
    const maiusculas = TODAS.filter(({ frase }) => /[a-ząęółśżźćń,] (Ty|Twój|Twoja|Twoje|Twoich|Twojego|Twoim|Ciebie|Cię|Tobie|Tobą)\b/.test(frase))
      .map(({ caminho, frase }) => `${caminho}: ${frase.slice(0, 80)}`)
    expect(maiusculas).toEqual([])
  })

  it('"Online" and "Offline" stay as they are (owner\'s decision)', () => {
    expect(pl.members?.groupOnline).toBe("Online")
    expect(pl.members?.groupOffline).toBe("Offline")
    expect(pl.activity?.online).toBe("Online")
  })

  it("the new sections carry the glossary names", () => {
    expect(pl.rail?.explore).toBe("Odkrywaj")
    expect(pl.rail?.marketplace).toBe("Marketplace")
  })

  it("phone texts say Stuknij, and only they do", () => {
    // Since 14/12/2026: "Stuknij" where the text is about a phone, "Kliknij" elsewhere.
    expect(pl.settings?.pushIosNota).toContain("stuknij")
    expect(pl.propostaDeAvisos?.iosTexto).toContain("stuknij")
    const stuknij = TODAS.filter(({ frase }) => /stukn/i.test(frase) && !/iPhon|iPad|Safari|ekran(u|ie)? początkow/i.test(frase))
      .map(({ caminho, frase }) => `${caminho}: ${frase.slice(0, 80)}`)
    expect(stuknij, `"Stuknij" in a text that is not about a phone:\n${stuknij.join("\n")}`).toEqual([])
  })
})
