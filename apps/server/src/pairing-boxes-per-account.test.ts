import { generateIdentity, toBase64, type ServerFrame } from "@enclave/protocol"
import { sha256 } from "@noble/hashes/sha2.js"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { Cliente, levantarServidor, type ServidorDeTeste } from "../testes/cliente-de-teste.js"
import { Gateway } from "./gateway.js"

/**
 * Pairing boxes are shared by the whole server, so one account, or one network,
 * keeps only a few open at once.
 *
 * An account keeps `PAIR_BOXES_PER_ACCOUNT` QR boxes with nobody in them yet:
 * opening one more closes its oldest (`expired`), so a person who opens the
 * QR again is never refused. A network keeps `PAIR_BOXES_PER_NETWORK` QR boxes.
 * A connection with no network key (a private or unknown address) shares one
 * server-wide cap on short-code opens.
 */

let servidor: ServidorDeTeste
const abertos: Cliente[] = []

beforeAll(async () => {
  servidor = await levantarServidor()
}, 30_000)
afterEach(() => {
  for (const cliente of abertos.splice(0)) cliente.fechar()
})
afterAll(async () => {
  await servidor?.fechar()
})

const newPairId = (): string => toBase64(sha256(crypto.getRandomValues(new Uint8Array(32)))).slice(0, 22)

let nextNameplate = 0
function freshNameplate(): string {
  const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"
  const n = nextNameplate++
  return `${alphabet[Math.floor(n / 31) % 31]}${alphabet[n % 31]}`
}

let network = 0
const otherNetwork = (): string => `198.51.${(network++ % 250) + 1}.20`

async function account(forwardedFor?: string): Promise<Cliente> {
  const client = await Cliente.ligarComCadeia(servidor.url, generateIdentity(servidor.casa), forwardedFor === undefined ? {} : { forwardedFor })
  abertos.push(client)
  return client
}

/** Frames read while waiting for an answer, kept for the test to look at. */
const seen = new Map<Cliente, ServerFrame[]>()
const seenBy = (client: Cliente): ServerFrame[] => seen.get(client) ?? []

async function answerTo(client: Cliente, pairId: string): Promise<ServerFrame & { reason?: string }> {
  for (let i = 0; i < 20; i++) {
    const frame = (await client.proximo()) as ServerFrame & { pairId?: string; reason?: string }
    if ((frame.t === "pair.opened" || frame.t === "pair.rejected") && frame.pairId === pairId) return frame
    seen.set(client, [...seenBy(client), frame])
    if (frame.t === "error" && frame.code === "timeout") break
  }
  throw new Error("no answer to pair.open")
}

async function openQr(client: Cliente): Promise<{ pairId: string; answer: ServerFrame & { reason?: string } }> {
  const pairId = newPairId()
  client.enviar({ t: "pair.open", pairId })
  return { pairId, answer: await answerTo(client, pairId) }
}

describe("pairing boxes per account and per network", () => {
  it("a fourth QR box closes the account's oldest empty one, and opens", async () => {
    const host = await account(otherNetwork())
    const first = await openQr(host)
    await openQr(host)
    await openQr(host)
    const fourth = await openQr(host)
    expect(fourth.answer.t).toBe("pair.opened")
    const frames = [...seenBy(host), ...(await host.ateAoPong())]
    expect(frames).toContainEqual(expect.objectContaining({ t: "pair.closed", pairId: first.pairId, reason: "expired" }))
  })

  it("a box with a guest in it is not the one closed", async () => {
    const host = await account(otherNetwork())
    const joined = await openQr(host)
    const guest = await Cliente.withoutAccount(servidor.url)
    abertos.push(guest)
    guest.enviar({ t: "pair.join", pairId: joined.pairId })
    await guest.proximoDe("pair.joined")
    await host.proximoDe("pair.joined")
    const second = await openQr(host)
    await openQr(host)
    await openQr(host)
    await openQr(host)
    const frames = [...seenBy(host), ...(await host.ateAoPong())]
    const closed = frames.filter((f) => f.t === "pair.closed").map((f) => (f as { pairId: string }).pairId)
    expect(closed).not.toContain(joined.pairId)
    expect(closed).toContain(second.pairId)
  })

  it("accounts that open boxes in a loop leave room for one more account", async () => {
    const original = Gateway.PAIR_CAIXAS_VIVAS
    Gateway.PAIR_CAIXAS_VIVAS = 16
    try {
      for (let k = 0; k < 5; k++) {
        const loop = await account(otherNetwork())
        for (let i = 0; i < 6; i++) await openQr(loop)
      }
      const honest = await account(otherNetwork())
      expect((await openQr(honest)).answer.t).toBe("pair.opened")
    } finally {
      Gateway.PAIR_CAIXAS_VIVAS = original
    }
  })

  it("the seventh QR box of one network is refused with rate-limited", async () => {
    const same = "203.0.113.77"
    const answers: string[] = []
    for (let i = 0; i < 7; i++) {
      const client = await account(same)
      const { answer } = await openQr(client)
      answers.push(answer.t === "pair.rejected" ? `rejected:${answer.reason}` : answer.t)
    }
    expect(answers.slice(0, 6).every((a) => a === "pair.opened")).toBe(true)
    expect(answers[6]).toBe("rejected:rate-limited")
  })

  it("short codes from connections with no network key share one server cap", async () => {
    const answers: string[] = []
    for (let i = 0; i < Gateway.PAIR_CODE_OPENS_NO_NETWORK_PER_MINUTE + 1; i++) {
      const client = await Cliente.withoutAccount(servidor.url)
      abertos.push(client)
      const pairId = newPairId()
      client.enviar({ t: "pair.code.open", nameplate: freshNameplate(), pairId })
      const answer = await answerTo(client, pairId)
      answers.push(answer.t === "pair.rejected" ? `rejected:${answer.reason}` : answer.t)
      client.fechar()
    }
    expect(answers.at(-1)).toBe("rejected:rate-limited")
  })
})
