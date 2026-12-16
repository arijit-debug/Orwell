import { generateIdentity, moradaDeSala } from "@enclave/protocol"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { Cliente, levantarServidor, type ServidorDeTeste } from "../testes/cliente-de-teste.js"

/**
 * Who frees a room's place: its maker, the channel's founder, or any member
 * once the maker has left the channel. Always while subscribed.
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

async function account(): Promise<{ client: Cliente; address: string }> {
  const identity = generateIdentity(servidor.casa)
  const client = await Cliente.ligar(servidor.url, identity)
  abertos.push(client)
  return { client, address: identity.address }
}

async function claim(client: Cliente, channel: string, room: string): Promise<void> {
  client.enviar({ t: "room.claim", channel, room })
  await client.proximoDe("room.claim.result")
}

async function release(client: Cliente, channel: string, room: string): Promise<void> {
  client.enviar({ t: "room.release", channel, room })
  await client.ateAoPong()
}

describe("who frees a room", () => {
  it("not another member; the maker; the founder; any member once the maker left", async () => {
    const a = await account()
    const b = await account()
    const c = await account()
    const channel = moradaDeSala(servidor.casa)
    servidor.enclave.store.claimChannel(channel, a.address, true)
    for (const x of [a, b, c]) servidor.enclave.store.subscribe(channel, x.address)
    const count = (address: string) => servidor.enclave.store.roomsCreatedBy(address)

    await claim(a.client, channel, "r-1")
    expect(count(a.address)).toBe(1)
    await release(b.client, channel, "r-1")
    expect(count(a.address)).toBe(1)
    await release(a.client, channel, "r-1")
    expect(count(a.address)).toBe(0)

    await claim(b.client, channel, "r-2")
    expect(count(b.address)).toBe(1)
    await release(a.client, channel, "r-2")
    expect(count(b.address)).toBe(0)

    await claim(b.client, channel, "r-3")
    expect(count(b.address)).toBe(1)
    servidor.enclave.store.unsubscribe(channel, b.address)
    await release(c.client, channel, "r-3")
    expect(servidor.enclave.store.roomIsCounted(channel, "r-3")).toBe(false)
  })
})
