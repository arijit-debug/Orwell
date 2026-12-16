import { generateIdentity, identityFromPrivateKey, moradaDeSala, type Identity } from "@enclave/protocol"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { Cliente, levantarServidor, type ServidorDeTeste } from "../testes/cliente-de-teste.js"
import { PACOTE_DE_TESTE } from "../testes/convite-com-prova.js"
import { fromBase64 } from "@enclave/protocol"
import { Gateway } from "./gateway.js"

/**
 * An account's invite keys are kept for the people near it.
 *
 * "Near": the account itself, or an account that shares a channel with it that
 * is neither the common room nor a public voice room. Anybody else is a
 * stranger, and strangers have a cap per pair (asker, target) and per target,
 * and never take the last `KEY_PACKAGES_KEPT_FOR_NEAR` packages of a device.
 * Past a cap the answer is the one of an empty pool, with `retryAfterMs`, and
 * nothing is spent. Loopback connections (development on this machine) are left
 * alone, as by the other brakes.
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

const PACKAGE = fromBase64(PACOTE_DE_TESTE)

let network = 0
const otherNetwork = (): string => `198.18.${(network++ % 250) + 1}.40`

/** From a public network: loopback (development on this machine) is left alone, as by the other brakes. */
async function connect(identity: Identity = generateIdentity(servidor.casa)): Promise<{ client: Cliente; identity: Identity }> {
  const client = await Cliente.ligarComCadeia(servidor.url, identity, { forwardedFor: otherNetwork() })
  abertos.push(client)
  return { client, identity }
}

/** `n` packages for the target's device, straight into the store. */
function publish(target: Identity, n: number): void {
  servidor.enclave.store.publishKeyPackages(target.address, Array.from({ length: n }, () => PACKAGE), false, target.deviceSigningPublicKey)
}

const left = (target: Identity): number => servidor.enclave.store.availableKeyPackages(target.address)

async function claims(client: Cliente, target: string, n: number): Promise<{ served: number; held: number }> {
  let served = 0
  let held = 0
  for (let i = 0; i < n; i++) {
    client.enviar({ t: "keypackage.claim", address: target })
    const answer = await client.proximoDe("keypackage.claimed")
    if (answer.keyPackage !== null) served++
    else if (answer.retryAfterMs !== undefined) held++
  }
  return { served, held }
}

describe("invite keys under strangers' claims", () => {
  it("a stranger takes at most the per-pair cap an hour; the next answer is empty with retryAfterMs", async () => {
    const v = await connect()
    const x = await connect()
    publish(v.identity, 100)
    const r = await claims(x.client, v.identity.address, 12)
    expect(r.served).toBe(Gateway.STRANGER_CLAIMS_PER_PAIR_PER_HOUR)
    expect(r.held).toBe(12 - Gateway.STRANGER_CLAIMS_PER_PAIR_PER_HOUR)
    expect(left(v.identity)).toBe(100 - Gateway.STRANGER_CLAIMS_PER_PAIR_PER_HOUR)
  })

  it("many strangers together take at most the per-target cap, and never the last packages of a device", async () => {
    const v = await connect()
    publish(v.identity, 100)
    let served = 0
    for (let k = 0; k < 10; k++) {
      const x = await connect()
      served += (await claims(x.client, v.identity.address, 8)).served
      x.client.fechar()
    }
    expect(served).toBeLessThanOrEqual(Gateway.STRANGER_CLAIMS_PER_TARGET_PER_HOUR)
    expect(left(v.identity)).toBeGreaterThanOrEqual(100 - Gateway.STRANGER_CLAIMS_PER_TARGET_PER_HOUR)

    const w = await connect()
    publish(w.identity, 15)
    const y = await connect()
    expect((await claims(y.client, w.identity.address, 8)).served).toBe(15 - Gateway.KEY_PACKAGES_KEPT_FOR_NEAR)
    expect(left(w.identity)).toBe(Gateway.KEY_PACKAGES_KEPT_FOR_NEAR)
  })

  it("an account that shares a private channel with the target still gets a key when the pool is low", async () => {
    const v = await connect()
    const m = await connect()
    const channel = moradaDeSala(servidor.casa)
    servidor.enclave.store.claimChannel(channel, v.identity.address)
    servidor.enclave.store.subscribe(channel, v.identity.address)
    servidor.enclave.store.subscribe(channel, m.identity.address)
    publish(v.identity, 3)
    expect((await claims(m.client, v.identity.address, 3)).served).toBe(3)
  })

  it("the account's own devices claim its keys without the strangers' caps", async () => {
    const account = generateIdentity(servidor.casa)
    const second = identityFromPrivateKey(account.signingPrivateKey, servidor.casa)
    publish(account, 100)
    const { client } = await connect(second)
    expect((await claims(client, account.address, 57)).served).toBe(57)
  })

  it("sharing only the common room does not make an account near", async () => {
    const v = await connect()
    const x = await connect()
    servidor.enclave.store.subscribe(servidor.sala, v.identity.address)
    servidor.enclave.store.subscribe(servidor.sala, x.identity.address)
    publish(v.identity, 100)
    const r = await claims(x.client, v.identity.address, 9)
    expect(r.served).toBe(Gateway.STRANGER_CLAIMS_PER_PAIR_PER_HOUR)
    expect(r.held).toBe(9 - Gateway.STRANGER_CLAIMS_PER_PAIR_PER_HOUR)
  })
})

describe("loopback", () => {
  it("is left alone: development on this machine claims as before", async () => {
    const v = await connect()
    publish(v.identity, 5)
    const local = await Cliente.ligar(servidor.url, generateIdentity(servidor.casa))
    abertos.push(local)
    expect((await claims(local, v.identity.address, 5)).served).toBe(5)
  })
})
