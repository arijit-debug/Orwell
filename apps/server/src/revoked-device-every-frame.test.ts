import { generateIdentity, identityFromPrivateKey, moradaDeSala, signDeviceManifest, toBase64, type Identity } from "@enclave/protocol"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { Cliente, levantarServidor, type ServidorDeTeste } from "../testes/cliente-de-teste.js"

/**
 * A removed device is refused on every frame, not only on the frames that touch
 * keys and files.
 *
 * The account's manifest can remove a device while that device still has frames
 * on the way. The store marks it removed at once; here the store is told
 * directly, so the device's socket stays open and its next frames are exactly
 * the ones "in flight". None of them may have an effect, and the device hears
 * `device-revoked`, as at login.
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

function devicesOfOneAccount(n: number): Identity[] {
  const account = generateIdentity(servidor.casa)
  return Array.from({ length: n }, () => identityFromPrivateKey(account.signingPrivateKey, servidor.casa))
}

function manifest(devices: readonly Identity[], version: number) {
  const first = devices[0]!
  if (!first.signingPrivateKey) throw new Error("no account key")
  return signDeviceManifest(first.signingPrivateKey, {
    address: first.address,
    version,
    devices: devices.map((device) => ({ deviceKey: device.deviceSigningPublicKey, addedAt: 1 })),
    signedAt: 1,
  })
}

describe("a removed device, on every frame", () => {
  it("frames that arrive after the removal have no effect, and the device hears device-revoked", async () => {
    const [a, b] = devicesOfOneAccount(2)
    const first = await Cliente.ligarComCadeia(servidor.url, a!)
    abertos.push(first)
    first.enviar({ t: "manifest.publish", manifest: manifest([a!, b!], 1) })
    expect((await first.proximoDe("manifest.published")).ok).toBe(true)

    const channel = moradaDeSala(servidor.casa)
    first.enviar({ t: "channel.subscribe", channels: [channel] })
    first.enviar({ t: "channel.send", channel, kind: "application", ciphertext: toBase64(new Uint8Array(64).fill(1)) })
    await first.proximoDe("channel.event")

    const second = await Cliente.ligarComCadeia(servidor.url, b!)
    abertos.push(second)

    // The removal lands in the store; the socket of the removed device is still open.
    const result = servidor.enclave.store.putDeviceManifest(manifest([a!], 2), [toBase64(b!.deviceSigningPublicKey)])
    expect(result.ok).toBe(true)

    second.enviar({ t: "channel.owner", channel })
    second.enviar({ t: "channel.send", channel, kind: "application", ciphertext: toBase64(new Uint8Array(64).fill(2)) })
    const frames = await second.recolher(800)
    expect(frames.filter((f) => f.t === "channel.owner.result")).toEqual([])
    expect(frames.filter((f) => f.t === "channel.event")).toEqual([])
    expect(frames.some((f) => f.t === "error" && f.code === "device-revoked")).toBe(true)
    // Nothing reached the channel: the first device, subscribed, hears no event from it.
    expect((await first.ateAoPong()).filter((f) => f.t === "channel.event")).toEqual([])
  })

  it("a device that is still in the manifest keeps working", async () => {
    const [a, b] = devicesOfOneAccount(2)
    const first = await Cliente.ligarComCadeia(servidor.url, a!)
    abertos.push(first)
    first.enviar({ t: "manifest.publish", manifest: manifest([a!, b!], 1) })
    expect((await first.proximoDe("manifest.published")).ok).toBe(true)
    const channel = moradaDeSala(servidor.casa)
    first.enviar({ t: "channel.subscribe", channels: [channel] })
    first.enviar({ t: "channel.owner", channel })
    expect((await first.proximoDe("channel.owner.result")).owner).toBe(a!.address)
  })
})
