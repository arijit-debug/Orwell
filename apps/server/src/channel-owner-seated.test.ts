import { generateIdentity, moradaDeSala, toBase64 } from "@enclave/protocol"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { Cliente, levantarServidor, type ServidorDeTeste } from "../testes/cliente-de-teste.js"
import { conviteComProva } from "../testes/convite-com-prova.js"

/**
 * The founder of a community is told only to its members.
 *
 * `channel.owner` answers `owner: null` to an account with no seat in the
 * channel. The read-only answer of `channel.claim` (a used channel, an account
 * with no seat) does not name the founder of a channel that has invites. A
 * direct has no invites, so the device that forgot one still reads its peer there.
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

async function connect(): Promise<{ client: Cliente; address: string }> {
  const identity = generateIdentity(servidor.casa)
  const client = await Cliente.ligar(servidor.url, identity)
  abertos.push(client)
  return { client, address: identity.address }
}

/** A used channel founded by `founder`, optionally with one live invite. */
async function usedChannel(founder: Cliente, withInvite: boolean): Promise<string> {
  const channel = moradaDeSala(servidor.casa)
  founder.enviar({ t: "channel.subscribe", channels: [channel] })
  founder.enviar({ t: "channel.send", channel, kind: "application", ciphertext: toBase64(new Uint8Array(64).fill(7)) })
  await founder.proximoDe("channel.event")
  if (withInvite) {
    founder.enviar({ t: "invite.create", channel, ...conviteComProva().criar, expiresAt: null, maxUses: null })
    await founder.proximoDe("invite.created")
  }
  return channel
}

describe("the founder is told only to members", () => {
  it("channel.owner: null to an account with no seat; the founder, with desdeOInicio, to a member", async () => {
    const a = await connect()
    const b = await connect()
    const c = await connect()
    const channel = await usedChannel(a.client, true)
    servidor.enclave.store.subscribe(channel, b.address)

    c.client.enviar({ t: "channel.owner", channel })
    const toStranger = await c.client.proximoDe("channel.owner.result")
    expect(toStranger.owner).toBeNull()
    expect(toStranger.desdeOInicio).toBeUndefined()

    b.client.enviar({ t: "channel.owner", channel })
    const toMember = await b.client.proximoDe("channel.owner.result")
    expect(toMember.owner).toBe(a.address)
    expect(toMember.desdeOInicio).toBeDefined()
  })

  it("channel.claim on a used channel with invites does not name the founder to an account with no seat", async () => {
    const a = await connect()
    const c = await connect()
    const channel = await usedChannel(a.client, true)
    c.client.enviar({ t: "channel.claim", channel })
    expect(await c.client.proximoDe("channel.claim.result")).toMatchObject({ owner: "", mine: false, empty: false })
    // Nothing was written for the asker.
    expect(servidor.enclave.store.claimantOf(channel)).toBe(a.address)
  })

  it("a used channel with no invites (a direct) still names its founder, so a forgetful device finds its peer", async () => {
    const a = await connect()
    const d = await connect()
    const channel = await usedChannel(a.client, false)
    d.client.enviar({ t: "channel.claim", channel })
    expect(await d.client.proximoDe("channel.claim.result")).toMatchObject({ owner: a.address, mine: false, empty: false })
  })
})
