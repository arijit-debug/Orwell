import { ROTAS_DO_EXPLORAR } from "@enclave/protocol"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { levantarServidor, type ServidorDeTeste } from "../testes/cliente-de-teste.js"
import { CONFIG_DA_SALA_PUBLICA_POR_OMISSAO } from "./sala-publica.js"

/**
 * The official community in Explore (1.4.13). Listings are signed and opt-in, with an
 * MLS invite link; the public community has neither, so it never showed. The server is its
 * authority by design: page 1 of the index carries it as `oficial` (its address and how many
 * members it has) when, and only when, this server keeps the public community. It is not a
 * listing: no signature, no slot of anyone's 4, no staff hiding.
 */

let comSala: ServidorDeTeste
let semSala: ServidorDeTeste
beforeAll(async () => {
  comSala = await levantarServidor({ explorar: true, salaPublica: CONFIG_DA_SALA_PUBLICA_POR_OMISSAO })
  semSala = await levantarServidor({ explorar: true })
}, 30_000)
afterAll(async () => {
  await comSala?.fechar()
  await semSala?.fechar()
})

async function pagina(servidor: ServidorDeTeste, n: number): Promise<Record<string, unknown>> {
  const r = await servidor.enclave.app.inject({ method: "GET", url: `${ROTAS_DO_EXPLORAR.indice}?pagina=${n}` })
  return r.json() as Record<string, unknown>
}

describe("the official community in the Explore index (1.4.13)", () => {
  it("page 1 carries it when the server keeps the public community", async () => {
    const corpo = await pagina(comSala, 1)
    expect(corpo["oficial"]).toEqual({ canal: comSala.sala, membros: 0 })
    // Not a listing: the signed list is untouched.
    expect(corpo["anuncios"]).toEqual([])
    expect(corpo["total"]).toBe(0)
  })

  it("only on page 1", async () => {
    expect((await pagina(comSala, 2))["oficial"]).toBeUndefined()
  })

  it("a server without the public community has no official entry", async () => {
    expect((await pagina(semSala, 1))["oficial"]).toBeUndefined()
  })
})
