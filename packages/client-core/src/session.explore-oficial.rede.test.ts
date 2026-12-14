import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import {
  contasDeTeste,
  desligarContas,
  levantarServidor,
  type ContaDeTeste,
  type ServidorDeTeste,
} from "../../../apps/server/testes/cliente-de-teste.js"
import { CONFIG_DA_SALA_PUBLICA_POR_OMISSAO } from "../../../apps/server/src/sala-publica.js"

/**
 * The official community in Explore (1.4.13), through a real session: the index
 * carries the server's public community as `oficial`, only when it is the community this
 * server announced in `hello.ok`, and a server without one gives none.
 */

let comSala: ServidorDeTeste
let semSala: ServidorDeTeste
const abertas: ContaDeTeste[] = []
beforeAll(async () => {
  comSala = await levantarServidor({ explorar: true, salaPublica: CONFIG_DA_SALA_PUBLICA_POR_OMISSAO })
  semSala = await levantarServidor({ explorar: true })
}, 30_000)
afterEach(() => desligarContas(abertas.splice(0)))
afterAll(async () => {
  await comSala?.fechar()
  await semSala?.fechar()
})

describe("the official community in Explore, in the core (1.4.13)", { timeout: 120_000 }, () => {
  it("a newcomer who did not join it at sign-up reads it in the index, with its member count", async () => {
    const [ana] = await contasDeTeste(comSala, ["Ana"], { salaComum: false })
    abertas.push(ana!)
    const { listings, oficial } = await ana!.session.explore().index()
    expect(listings).toEqual([])
    expect(oficial).toEqual({ canal: comSala.sala, membros: expect.any(Number) })
  })

  it("a server without the public community: no official entry", async () => {
    const [ana] = await contasDeTeste(semSala, ["Ana"], { salaComum: false })
    abertas.push(ana!)
    expect((await ana!.session.explore().index()).oficial).toBeUndefined()
  })
})
