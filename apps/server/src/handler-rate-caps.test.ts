import { generateIdentity, moradaDeSala, type ServerFrame } from "@enclave/protocol"
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest"
import { Cliente, levantarServidor, type ServidorDeTeste } from "../testes/cliente-de-teste.js"
import { conviteComProva } from "../testes/convite-com-prova.js"
import { Gateway } from "./gateway.js"

/**
 * Requests that are cheap to send and cost the server work have caps of their
 * own, and every connection has one overall cap on frames per minute.
 */

let servidor: ServidorDeTeste
const abertos: Cliente[] = []

beforeAll(async () => {
  servidor = await levantarServidor({ channelsPerAccount: 50 })
}, 30_000)
afterEach(() => {
  for (const cliente of abertos.splice(0)) cliente.fechar()
})
afterAll(async () => {
  await servidor?.fechar()
})

let network = 0
const otherNetwork = (): string => `198.18.${(network++ % 250) + 1}.30`

async function account(forwardedFor?: string): Promise<{ client: Cliente; address: string }> {
  const identity = generateIdentity(servidor.casa)
  const client =
    forwardedFor === undefined
      ? await Cliente.ligar(servidor.url, identity)
      : await Cliente.ligarComCadeia(servidor.url, identity, { forwardedFor })
  abertos.push(client)
  return { client, address: identity.address }
}

function seatedChannel(addresses: string[]): string {
  const channel = moradaDeSala(servidor.casa)
  servidor.enclave.store.claimChannel(channel, addresses[0]!, true)
  for (const address of addresses) servidor.enclave.store.subscribe(channel, address)
  return channel
}

const ofType = <K extends ServerFrame["t"]>(frames: ServerFrame[], t: K) =>
  frames.filter((f): f is Extract<ServerFrame, { t: K }> => f.t === t)

describe("caps on requests that had none", () => {
  it("presence toggled in a loop reaches each peer a few times, and the last state is right", async () => {
    const b = await account()
    const peers = await Promise.all(Array.from({ length: 5 }, () => account()))
    const channel = seatedChannel([b.address, ...peers.map((p) => p.address)])
    for (const x of [b, ...peers]) {
      x.client.enviar({ t: "channel.subscribe", channels: [channel] })
      await x.client.ateAoPong()
    }
    for (const p of peers) await p.client.recolher(100)
    for (let i = 0; i < 400; i++) b.client.enviar({ t: "presence.set", visible: i % 2 === 1 })
    b.client.enviar({ t: "presence.set", visible: false })
    await new Promise((r) => setTimeout(r, Gateway.PRESENCE_ANNOUNCE_WINDOW_MS + 1_000))
    for (const p of peers) {
      const fromB = ofType(await p.client.recolher(200), "presence").filter((f) => f.address === b.address)
      expect(fromB.length).toBeGreaterThan(0)
      expect(fromB.length).toBeLessThanOrEqual(Gateway.PRESENCE_ANNOUNCES_PER_WINDOW + 1)
      expect(fromB.at(-1)?.online).toBe(false)
    }
  }, 20_000)

  it("channel.quota in a burst is answered every time from one count", async () => {
    const x = await account(otherNetwork())
    const spy = vi.spyOn(servidor.enclave.store, "roomsCreatedBy")
    try {
      for (let i = 0; i < 100; i++) x.client.enviar({ t: "channel.quota" })
      let answers = 0
      for (let i = 0; i < 100; i++) if ((await x.client.proximoDe("channel.quota.result")).rooms) answers++
      expect(answers).toBe(100)
      expect(spy.mock.calls.length).toBe(1)
    } finally {
      spy.mockRestore()
    }
  })

  it("a channel keeps a bounded number of live invites, and the list is bounded", async () => {
    const original = Gateway.INVITES_LIVE_PER_CHANNEL
    Gateway.INVITES_LIVE_PER_CHANNEL = 5
    try {
      const a = await account()
      const channel = seatedChannel([a.address])
      for (let i = 0; i < 6; i++) {
        a.client.enviar({ t: "invite.create", channel, ...conviteComProva().criar, expiresAt: null, maxUses: null })
      }
      expect(ofType(await a.client.ateAoPong(), "invite.created")).toHaveLength(5)
      expect(servidor.enclave.store.listInvites(channel)).toHaveLength(5)
    } finally {
      Gateway.INVITES_LIVE_PER_CHANNEL = original
    }
    const b = await account()
    const big = seatedChannel([b.address])
    for (let i = 0; i < Gateway.INVITE_LIST_LIMIT + 20; i++) {
      servidor.enclave.store.createInvite({ codeHash: conviteComProva().criar.codeHash, channel: big, expiresAt: null, maxUses: null })
    }
    b.client.enviar({ t: "invite.list", channel: big })
    expect((await b.client.proximoDe("invite.list.result")).invites).toHaveLength(Gateway.INVITE_LIST_LIMIT)
  })

  it("room.claim past its cap a minute is not counted", async () => {
    const a = await account()
    const channel = seatedChannel([a.address])
    for (let i = 0; i < 40; i++) a.client.enviar({ t: "room.claim", channel, room: `r-${i}` })
    expect(ofType(await a.client.ateAoPong(), "room.claim.result")).toHaveLength(Gateway.ROOM_CLAIMS_PER_MINUTE)
    expect(servidor.enclave.store.roomsCreatedBy(a.address)).toBe(Gateway.ROOM_CLAIMS_PER_MINUTE)
  })

  it("link previews have one cap for the whole server", async () => {
    const original = Gateway.LINK_PREVIEWS_SERVER_PER_MINUTE
    Gateway.LINK_PREVIEWS_SERVER_PER_MINUTE = 3
    try {
      const reasons: string[] = []
      for (let k = 0; k < 3; k++) {
        const x = await account()
        for (let i = 0; i < 2; i++) {
          x.client.enviar({ t: "link.preview", url: `https://127.0.0.1:9/${k}-${i}` })
          const answer = await x.client.proximoDe("link.preview.result")
          reasons.push(answer.ok ? "ok" : (answer.reason ?? ""))
        }
      }
      expect(reasons.filter((r) => r === "too many requests")).toHaveLength(3)
    } finally {
      Gateway.LINK_PREVIEWS_SERVER_PER_MINUTE = original
    }
  })

  it("one connection past the overall frame cap: counted; dropped only when dropping is on; ping answers, the connection stays", async () => {
    const original = Gateway.FRAMES_PER_MINUTE_PER_CONNECTION
    Gateway.FRAMES_PER_MINUTE_PER_CONNECTION = 200
    const before = servidor.enclave.gateway.lugares.contagem().contagens.framesOverCap.ultimaHora
    try {
      const x = await account()
      for (let i = 0; i < 260; i++) x.client.enviar({ t: "channel.quota" })
      expect(ofType(await x.client.recolher(1_500), "channel.quota.result")).toHaveLength(260)
      expect(servidor.enclave.gateway.lugares.contagem().contagens.framesOverCap.ultimaHora - before).toBeGreaterThanOrEqual(55)

      Gateway.FRAME_CAP_DROPS = true
      const y = await account()
      for (let i = 0; i < 260; i++) y.client.enviar({ t: "channel.quota" })
      const answered = ofType(await y.client.recolher(1_500), "channel.quota.result").length
      expect(answered).toBeLessThanOrEqual(200)
      expect(answered).toBeGreaterThanOrEqual(195)
      await y.client.ateAoPong()
    } finally {
      Gateway.FRAMES_PER_MINUTE_PER_CONNECTION = original
      Gateway.FRAME_CAP_DROPS = false
    }
  })
})
