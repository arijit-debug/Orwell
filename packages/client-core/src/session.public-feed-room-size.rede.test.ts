import { captionDoRich, EVENTO_PUBLICO_MAX_BYTES, RichDoc } from "@enclave/protocol"
import { afterEach, describe, expect, it } from "vitest"
import { bytesQueAindaCabem, caracteresDeDataUrl, PUBLIC_POST_PAYLOAD_MAX_BYTES } from "./anexos.js"
import { CONFIG_DA_SALA_PUBLICA_POR_OMISSAO } from "../../../apps/server/src/sala-publica.js"
import {
  ate,
  contasDeTeste,
  desligarContas,
  levantarServidor,
  type ContaDeTeste,
  type ServidorDeTeste,
} from "../../../apps/server/testes/cliente-de-teste.js"

/**
 * Posts in a feed room of the official community (1.4.13). In 1.4.12 every
 * post there failed with a size error, with or without a photo.
 */

let servidor: ServidorDeTeste | undefined
let contas: ContaDeTeste[] = []

afterEach(async () => {
  desligarContas(contas)
  contas = []
  await servidor?.fechar()
  servidor = undefined
})

async function subir(): Promise<ServidorDeTeste> {
  servidor = await levantarServidor({
    salaPublica: CONFIG_DA_SALA_PUBLICA_POR_OMISSAO,
  })
  return servidor
}

async function feedRoom(): Promise<{ s: ServidorDeTeste; ana: ContaDeTeste; bruno: ContaDeTeste; room: string }> {
  const s = await subir()
  contas = await contasDeTeste(s, ["ana"])
  const [ana] = contas as [ContaDeTeste]
  await ate(() => ana.session.salaPublica.juntos, "the founder joined")
  const [bruno] = (await contasDeTeste(s, ["bruno"])) as [ContaDeTeste]
  contas.push(bruno)
  await ate(() => bruno.session.salaPublica.juntos, "the member joined")
  const room = "forum-news"
  await ana.session.upsertRoom(s.sala, { room, name: "News", kind: "text", layout: "feed" })
  await ate(() => bruno.session.roomsOf(s.sala).some((entry) => entry.room === room && entry.layout === "feed"), "the member sees the feed room")
  return { s, ana, bruno, room }
}

/** A photo as the web bridge hands it to the core (`apps/web/src/bridge.ts`, `postNaSala`). */
function bridgePhoto(caracteres: number) {
  const inline = `data:image/jpeg;base64,${"A".repeat(caracteres)}`
  return { url: "", inline, key: "", nonce: "", digest: "", kind: "image" as const, name: "imagem-1", mediaType: "image/jpeg", byteLength: inline.length }
}

describe("public community feed room: posting", () => {
  it("text with formatting, as the composer sends it", async () => {
    const { s, ana, bruno, room } = await feedRoom()
    const rich = RichDoc.parse({ v: 1, blocks: [{ k: "p", runs: [{ t: "Olá " }, { t: "mundo", m: ["b"] }] }] })
    const id = await ana.session.postNaSala(s.sala, room, captionDoRich(rich), [], { rich })
    await ate(() => bruno.session.history(s.sala).some(({ payload }) => payload.t === "post" && payload.id === id), "the member reads it")
  }, 30_000)

  it("a small photo from the web bridge", async () => {
    const { s, ana, bruno, room } = await feedRoom()
    const id = await ana.session.postNaSala(s.sala, room, "Com foto", [], { media: [bridgePhoto(20_000)] })
    await ate(() => bruno.session.history(s.sala).some(({ payload }) => payload.t === "post" && payload.id === id), "the member reads it")
  }, 30_000)

  it("a photo at the most the room composer allows goes through", async () => {
    const { s, ana, bruno, room } = await feedRoom()
    const texto = "Uma fotografia da praia, com acentos: ação, coração."
    const ocupado = new TextEncoder().encode(JSON.stringify({ caption: texto, tags: [] })).length
    const foto = bridgePhoto(caracteresDeDataUrl(bytesQueAindaCabem(ocupado, "image/jpeg", PUBLIC_POST_PAYLOAD_MAX_BYTES), "image/jpeg") - "data:image/jpeg;base64,".length)
    const id = await ana.session.postNaSala(s.sala, room, texto, [], { media: [foto] })
    await ate(() => bruno.session.history(s.sala).some(({ payload }) => payload.t === "post" && payload.id === id), "the member reads it")
  }, 30_000)

  it("a post over the public cap says so", async () => {
    const { s, ana, room } = await feedRoom()
    const erro = await ana.session.postNaSala(s.sala, room, "Grande", [], { media: [bridgePhoto(200_000)] }).catch((e: unknown) => e as Error)
    expect(erro).toBeInstanceOf(Error)
    expect((erro as Error).message).toBe("public-event-too-large")
    expect((erro as Error).cause).toEqual({ max: EVENTO_PUBLICO_MAX_BYTES })
  }, 30_000)
})
