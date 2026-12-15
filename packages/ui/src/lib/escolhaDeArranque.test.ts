import { describe, expect, it } from "vitest"
import { escolhaDeArranque, type DadosDoArranque } from "./escolhaDeArranque.js"

const OFICIAL = "!orwell:casa.pt"
const LAGAR = "!lagar:casa.pt"
const HORTA = "!horta:casa.pt"

const base: DadosDoArranque = { comunidades: [LAGAR, HORTA], ordem: undefined, oficial: null, oficialConhecida: false, membroDaOficial: true, esperaAcabou: false }
const escolher = (canal: string | null) => ({ tipo: "escolher", canal })
const ESPERAR = { tipo: "esperar" }

describe("the start-up selection (1.4.14)", () => {
  it("a member, no stored order, the official community not in yet: wait", () => {
    expect(escolhaDeArranque(base)).toEqual(ESPERAR)
  })
  it("it arrives: it is first", () => {
    expect(escolhaDeArranque({ ...base, comunidades: [LAGAR, HORTA, OFICIAL], oficial: OFICIAL, oficialConhecida: true })).toEqual(escolher(OFICIAL))
  })
  it("the ceiling passed: the first that is there", () => {
    expect(escolhaDeArranque({ ...base, esperaAcabou: true })).toEqual(escolher(LAGAR))
  })
  it("the server has no official community: no wait", () => {
    expect(escolhaDeArranque({ ...base, oficialConhecida: true })).toEqual(escolher(LAGAR))
  })
  it("not a member: no wait, the core's first", () => {
    expect(escolhaDeArranque({ ...base, membroDaOficial: false })).toEqual(escolher(LAGAR))
  })
  it("the preferences are not read yet: wait, whatever the list", () => {
    expect(escolhaDeArranque({ ...base, membroDaOficial: false, preferenciasLidas: false })).toEqual(ESPERAR)
    expect(escolhaDeArranque({ ...base, preferenciasLidas: false, esperaAcabou: true })).toEqual(escolher(LAGAR))
  })
  it("a stored order whose first is there: that one, no wait", () => {
    expect(escolhaDeArranque({ ...base, ordem: `${HORTA} ${OFICIAL} ${LAGAR}` })).toEqual(escolher(HORTA))
  })
  it("a stored order whose first is not there and the official one is unknown: wait (bounded by the ceiling)", () => {
    expect(escolhaDeArranque({ ...base, ordem: `${OFICIAL} ${HORTA} ${LAGAR}` })).toEqual(ESPERAR)
  })
  it("the official one known: wait only if it comes before every community that is there", () => {
    const sabida = { ...base, oficial: OFICIAL, oficialConhecida: true }
    expect(escolhaDeArranque({ ...sabida, ordem: `${OFICIAL} ${HORTA}` })).toEqual(ESPERAR)
    expect(escolhaDeArranque({ ...sabida, ordem: `${HORTA} ${OFICIAL}` })).toEqual(escolher(HORTA))
    // A first key that is a community the person left, and the official one has no place: no wait.
    expect(escolhaDeArranque({ ...sabida, ordem: `!velha:casa.pt ${LAGAR}` })).toEqual(escolher(LAGAR))
  })
  it("nothing to choose: null, and the next list decides", () => {
    expect(escolhaDeArranque({ ...base, comunidades: [], membroDaOficial: false })).toEqual(escolher(null))
  })
})
