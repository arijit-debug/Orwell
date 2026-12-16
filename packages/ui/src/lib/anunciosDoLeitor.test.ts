import { describe, expect, it } from "vitest"
import { strings } from "../strings.js"
import type { ChatMessage } from "../types.js"
import { criarTectoDeAnuncios, JANELA_MS, resumoParaLeitor, RESUMO_MAX, type Relogio } from "./anunciosDoLeitor.js"

/** A clock the test turns by hand: `andar(ms)` moves time and runs what is due. */
function relogioFalso(): Relogio & { andar: (ms: number) => void } {
  let agora = 0
  let proximo = 1
  const agendados = new Map<number, { em: number; fn: () => void }>()
  return {
    agora: () => agora,
    agendar: (fn, ms) => {
      const id = proximo++
      agendados.set(id, { em: agora + ms, fn })
      return id
    },
    cancelar: (id) => {
      agendados.delete(id as number)
    },
    andar: (ms) => {
      const fim = agora + ms
      for (;;) {
        const devidos = [...agendados.entries()].filter(([, a]) => a.em <= fim).sort((a, b) => a[1].em - b[1].em)
        const primeiro = devidos[0]
        if (!primeiro) break
        agendados.delete(primeiro[0])
        agora = primeiro[1].em
        primeiro[1].fn()
      }
      agora = fim
    },
  }
}

const payload = (over: Partial<ChatMessage["payload"]>): ChatMessage["payload"] => ({ t: "message", id: "m", sentAt: 1, ...over })
const nomes = (endereco: string): string => (endereco === "@bruno-alves-cedro-lima:s" ? "Bruno" : "?")

describe("the screen reader limit", () => {
  it("six messages in a minute give six lines", () => {
    const relogio = relogioFalso()
    const ditas: string[] = []
    const tecto = criarTectoDeAnuncios((linha) => ditas.push(linha), relogio)
    for (let i = 1; i <= 6; i++) {
      tecto.receber(`linha ${i}`)
      relogio.andar(5_000)
    }
    expect(ditas).toEqual(["linha 1", "linha 2", "linha 3", "linha 4", "linha 5", "linha 6"])
    relogio.andar(JANELA_MS)
    expect(ditas).toHaveLength(6)
  })

  it("the seventh and later give one count line when the minute turns", () => {
    const relogio = relogioFalso()
    const ditas: string[] = []
    const tecto = criarTectoDeAnuncios((linha) => ditas.push(linha), relogio)
    for (let i = 1; i <= 10; i++) tecto.receber(`linha ${i}`)
    expect(ditas).toHaveLength(6)
    relogio.andar(JANELA_MS - 1)
    expect(ditas).toHaveLength(6)
    relogio.andar(1)
    expect(ditas).toEqual([...ditas.slice(0, 6), strings.leitorDeEcra.muitas(4)])
    // A new minute: the lines are said again.
    tecto.receber("depois")
    expect(ditas.at(-1)).toBe("depois")
  })

  it("clearing (a room change) drops the count of the minute", () => {
    const relogio = relogioFalso()
    const ditas: string[] = []
    const tecto = criarTectoDeAnuncios((linha) => ditas.push(linha), relogio)
    for (let i = 1; i <= 8; i++) tecto.receber(`linha ${i}`)
    tecto.limpar()
    relogio.andar(JANELA_MS)
    expect(ditas).toHaveLength(6)
    tecto.receber("outra sala")
    expect(ditas.at(-1)).toBe("outra sala")
  })
})

describe("the summary the reader says", () => {
  it("the summary has no formatting marks and names the mentioned people", () => {
    const resumo = resumoParaLeitor(payload({ body: "**olá** *a* ~~todos~~ `x`, @bruno-alves-cedro-lima:s" }), nomes)
    expect(resumo).toBe("olá a todos x, Bruno")
  })

  it("a spoiler is never read", () => {
    const resumo = resumoParaLeitor(payload({ body: "o fim: ||ele morre||" }), nomes)
    expect(resumo).toBe(`o fim: ${strings.leitorDeEcra.spoiler}`)
    expect(resumo).not.toContain("morre")
  })

  it("an image, a file and a poll have their word", () => {
    expect(resumoParaLeitor(payload({ attachments: [{ mediaType: "image/png", name: "a.png" }] }), nomes)).toBe(
      strings.leitorDeEcra.imagem,
    )
    expect(resumoParaLeitor(payload({ attachments: [{ mediaType: "application/pdf", name: "a.pdf" }] }), nomes)).toBe(
      strings.leitorDeEcra.ficheiro,
    )
    expect(resumoParaLeitor(payload({ body: "Qual?\n1. a\n2. b", poll: { question: "Qual?", options: ["a", "b"] } } as never), nomes)).toBe(
      strings.leitorDeEcra.votacao,
    )
  })

  it("cut at 120 characters", () => {
    const resumo = resumoParaLeitor(payload({ body: "a".repeat(400) }), nomes)
    expect(resumo).not.toBeNull()
    expect(resumo!.length).toBeLessThanOrEqual(RESUMO_MAX)
    expect(RESUMO_MAX).toBe(120)
  })

  it("a message with nothing to say gives nothing", () => {
    expect(resumoParaLeitor(payload({ body: "   " }), nomes)).toBeNull()
  })
})
