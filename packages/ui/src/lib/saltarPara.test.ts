import { describe, expect, it } from "vitest"
import type { ChannelRoom } from "../bridge.js"
import { destinosDoAparelho, procurarDestinos, salasQueVe, type Destino } from "./saltarPara.js"

const sala = (room: string, name: string, category = ""): ChannelRoom => ({ room, name, category, kind: "text", position: 0 })

const comunidade = (canal: string, nome: string): Destino => ({ tipo: "comunidade", chave: `c:${canal}`, nome, canal })
const salaEm = (canal: string, room: string, nome: string, nomeDaComunidade: string): Destino => ({
  tipo: "sala",
  chave: `s:${canal}:${room}`,
  nome,
  canal,
  room,
  comunidade: nomeDaComunidade,
})

describe("go to: ranking", () => {
  const destinos: Destino[] = [
    salaEm("!a", "x", "Notas gerais", "Lagar"),
    comunidade("!g", "Geral do bairro"),
    salaEm("!a", "y", "Assembleia", "Lagar"),
  ]

  it("a prefix ranks above a match in the middle", () => {
    expect(procurarDestinos(destinos, "ger", []).map((d) => d.nome)).toEqual(["Geral do bairro", "Notas gerais"])
    // A word that starts with the text ranks above text in the middle of a word.
    expect(procurarDestinos(destinos, "emb", []).map((d) => d.nome)).toEqual(["Assembleia"])
    const tres: Destino[] = [salaEm("!a", "1", "Assembleia", "L"), salaEm("!a", "2", "A bleia", "L"), salaEm("!a", "3", "Bleia", "L")]
    expect(procurarDestinos(tres, "bleia", []).map((d) => d.nome)).toEqual(["Bleia", "A bleia", "Assembleia"])
  })

  it("accents and case are folded", () => {
    const comAcento: Destino[] = [comunidade("!p", "Pátio da Câmara")]
    expect(procurarDestinos(comAcento, "camara", [])).toHaveLength(1)
    expect(procurarDestinos(comAcento, "PATIO", [])).toHaveLength(1)
    expect(procurarDestinos([comunidade("!q", "patio")], "Pátio", [])).toHaveLength(1)
  })

  it("at most fifty", () => {
    const muitos = Array.from({ length: 80 }, (_, i) => comunidade(`!c${i}`, `Sala ${i}`))
    expect(procurarDestinos(muitos, "sala", [])).toHaveLength(50)
  })

  it("an empty query gives the recent ones, the last first, and only those still there", () => {
    const recentes = ["s:!a:y", "c:!sumiu", "c:!g"]
    expect(procurarDestinos(destinos, "", recentes).map((d) => d.chave)).toEqual(["s:!a:y", "c:!g"])
    expect(procurarDestinos(destinos, "   ", recentes).map((d) => d.chave)).toEqual(["s:!a:y", "c:!g"])
  })
})

describe("go to: candidates", () => {
  it("a room this account cannot see is never a candidate", () => {
    const salas = [sala("", "Geral"), sala("pub", "Pública", "Todos"), sala("adm", "Direcção", "Restrita")]
    const categorias = [
      { category: "Todos", roles: [] },
      { category: "Restrita", roles: ["direccao"] },
    ]
    const membro = salasQueVe(salas, categorias, { papeis: [], administra: false })
    expect(membro.map((s) => s.room)).toEqual(["", "pub"])
    const comCargo = salasQueVe(salas, categorias, { papeis: ["direccao"], administra: false })
    expect(comCargo.map((s) => s.room)).toEqual(["", "pub", "adm"])
    expect(salasQueVe(salas, categorias, { papeis: [], administra: true })).toHaveLength(3)
  })

  it("every community, its rooms with the community name, and each person once", () => {
    const destinos = destinosDoAparelho({
      comunidades: [{ canal: "!a", nome: "Lagar", salas: [sala("", "Geral"), sala("x", "Obras")] }],
      pessoas: [
        { morada: "@ana:casa.pt", nome: "Ana", directa: "!dm-ana" },
        { morada: "@rui:casa.pt", nome: "Rui", directa: null },
      ],
    })
    expect(destinos.map((d) => [d.tipo, d.nome, d.comunidade ?? null])).toEqual([
      ["comunidade", "Lagar", null],
      ["sala", "Geral", "Lagar"],
      ["sala", "Obras", "Lagar"],
      ["pessoa", "Ana", null],
      ["pessoa", "Rui", null],
    ])
    expect(new Set(destinos.map((d) => d.chave)).size).toBe(destinos.length)
  })

  it("a private room opens its own group", () => {
    const privada: ChannelRoom = { ...sala("seg", "Segredo"), privada: "!filho" }
    const [, , destino] = destinosDoAparelho({ comunidades: [{ canal: "!a", nome: "Lagar", salas: [sala("", "Geral"), privada] }], pessoas: [] })
    expect(destino).toMatchObject({ tipo: "sala", canal: "!a", room: "seg", privada: "!filho" })
  })
})
