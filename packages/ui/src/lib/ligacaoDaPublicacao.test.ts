import { describe, expect, it } from "vitest"
import { destinoDaPublicacao, lerLigacaoDaPublicacao, ligacaoDaPublicacao } from "./ligacaoDaPublicacao.js"
import { lerLigacaoInterna } from "./ligacaoInterna.js"

const ANA = "@ginvodra-sastybis-dirgybus-boblytum:orwell.pt"

describe("the link to a post of a personal feed (1.4.16, F16)", () => {
  it("is the message path with the author and the id in the fragment", () => {
    const ligacao = ligacaoDaPublicacao("orwell.pt", ANA, { autor: ANA, id: "p/1" })
    expect(ligacao).toBe(`https://orwell.pt/app/m#/publicacao/${encodeURIComponent(ANA)}/p%2F1`)
    expect(lerLigacaoDaPublicacao(new URL(ligacao).hash)).toEqual({ autor: ANA, id: "p/1" })
  })

  it("reads nothing from a fragment that is not one, or is malformed", () => {
    expect(lerLigacaoDaPublicacao("#m=a/b/c")).toBeNull()
    expect(lerLigacaoDaPublicacao("#/publicacao/x/1")).toBeNull()
    expect(lerLigacaoDaPublicacao(`#/publicacao/${encodeURIComponent(ANA)}`)).toBeNull()
    expect(lerLigacaoDaPublicacao(`#/publicacao/${encodeURIComponent(ANA)}/`)).toBeNull()
    expect(lerLigacaoDaPublicacao("#/publicacao/%E0%A4%A/1")).toBeNull()
  })

  it("a click on it inside the app is a post link, and a message link stays a message link", () => {
    const ligacao = ligacaoDaPublicacao("orwell.pt", ANA, { autor: ANA, id: "p1" })
    expect(lerLigacaoInterna(ligacao, "orwell.pt")).toEqual({ tipo: "publicacao", alvo: { autor: ANA, id: "p1" } })
    expect(lerLigacaoInterna("https://orwell.pt/app/m#m=%21c%3Ax//m1", "orwell.pt")).toEqual({ tipo: "mensagem", alvo: { channel: "!c:x", room: "", id: "m1" } })
    // On another server: not ours to open.
    expect(lerLigacaoInterna(ligacao, "outro.pt")).toBeNull()
  })

  it("opens for an account that has the post on this device, and gives Error 915 to one that has not", () => {
    const alvo = { autor: ANA, id: "p1" }
    expect(destinoDaPublicacao(alvo, "@bruno:orwell.pt", () => true)).toEqual({ tipo: "pessoa" })
    expect(destinoDaPublicacao(alvo, ANA, () => true)).toEqual({ tipo: "propria" })
    expect(destinoDaPublicacao(alvo, "@bruno:orwell.pt", () => false)).toEqual({ tipo: "sem-acesso" })
  })
})
