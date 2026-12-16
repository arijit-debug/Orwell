import { generateIdentity, moradaDeSala, toBase64 } from "@enclave/protocol"
import { addMembers, createChannel, generateKeyPackages } from "@enclave/crypto"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { Cliente, levantarServidor, type ServidorDeTeste } from "../testes/cliente-de-teste.js"
import { conviteComProva } from "../testes/convite-com-prova.js"

/**
 * A client that retries an invite while no member is online does not use the
 * invite up.
 *
 * The first redeem of an account spends one use. While that account waits for
 * a member, the same redeem again only checks the invite (it exists, the code
 * proof holds, it has not expired) and hands the request to the members again;
 * it spends nothing. Once a member admits the account (its Welcome), the next
 * redeem is a new one and pays again.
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

type Identity = ReturnType<typeof generateIdentity>

async function keyPackageOf(identity: Identity) {
  const [pkg] = await generateKeyPackages(identity, 1)
  if (!pkg) throw new Error("no key package")
  return pkg
}

const usesOf = (channel: string, codeHash: string): number | undefined =>
  servidor.enclave.store.listInvites(channel).find((i) => i.codeHash === codeHash)?.uses

describe("retrying an invite with no member online", () => {
  it("spends one use; the members hear the request when they come back; others still find it used up", async () => {
    const idA = generateIdentity(servidor.casa)
    const idB = generateIdentity(servidor.casa)
    const idC = generateIdentity(servidor.casa)
    let a = await Cliente.ligar(servidor.url, idA)
    const channel = moradaDeSala(servidor.casa)
    const group = await createChannel(idA, channel)
    a.enviar({ t: "channel.subscribe", channels: [channel] })
    a.enviar({ t: "channel.send", channel, kind: "application", ciphertext: toBase64(new Uint8Array(64).fill(3)) })
    await a.proximoDe("channel.event")
    const invite = conviteComProva()
    a.enviar({ t: "invite.create", channel, ...invite.criar, expiresAt: null, maxUses: 1 })
    await a.proximoDe("invite.created")
    a.fechar()
    await new Promise((r) => setTimeout(r, 200))

    const b = await Cliente.ligar(servidor.url, idB)
    abertos.push(b)
    const pkgB = await keyPackageOf(idB)
    const redeemB = invite.resgate(idB.address, toBase64(pkgB.wire))
    b.enviar(redeemB)
    b.enviar(redeemB)
    const toB = await b.ateAoPong()
    expect(toB.filter((f) => f.t === "invite.rejected")).toEqual([])
    expect(usesOf(channel, invite.criar.codeHash)).toBe(1)

    // A wrong code proof from B: unknown, and nothing spent.
    b.enviar({ ...redeemB, prova: conviteComProva().resgate(idB.address, toBase64(pkgB.wire)).prova })
    expect((await b.proximoDe("invite.rejected")).reason).toBe("unknown")
    expect(usesOf(channel, invite.criar.codeHash)).toBe(1)

    // A comes back; B tries a third time: A hears it, and still one use.
    a = await Cliente.ligar(servidor.url, idA)
    abertos.push(a)
    a.enviar({ t: "channel.subscribe", channels: [channel] })
    await a.ateAoPong()
    b.enviar(redeemB)
    expect((await a.proximoDe("invite.request")).address).toBe(idB.address)
    expect(usesOf(channel, invite.criar.codeHash)).toBe(1)

    // Somebody else: the invite is used up.
    const c = await Cliente.ligar(servidor.url, idC)
    abertos.push(c)
    c.enviar(invite.resgate(idC.address, toBase64((await keyPackageOf(idC)).wire)))
    expect((await c.proximoDe("invite.rejected")).reason).toBe("exhausted")

    // A admits B with a Welcome. B leaves and redeems again: that is a new redeem, and the invite is used up.
    const admission = await addMembers(group, [pkgB.publicPackage])
    a.enviar({ t: "channel.send", channel, kind: "handshake", ciphertext: toBase64(admission.commit) })
    await a.proximoDe("channel.event")
    if (!admission.welcome) throw new Error("no Welcome")
    a.enviar({ t: "channel.send", channel, kind: "welcome", ciphertext: toBase64(admission.welcome), recipient: idB.address })
    await a.ateAoPong()
    await b.ateAoPong()
    servidor.enclave.store.unsubscribe(channel, idB.address)
    const again = invite.resgate(idB.address, toBase64((await keyPackageOf(idB)).wire))
    b.enviar(again)
    expect((await b.proximoDe("invite.rejected")).reason).toBe("exhausted")
  })
})
