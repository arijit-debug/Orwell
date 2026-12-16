import { generateIdentity, moradaDeSala, parseServerName, toBase64 } from "@enclave/protocol"
import { addMembers, createChannel, generateKeyPackages } from "@enclave/crypto"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest"
import { Cliente } from "../testes/cliente-de-teste.js"
import { conviteComProva } from "../testes/convite-com-prova.js"
import { buildServer, type Enclave } from "./app.js"
import type { ServerConfig } from "./config.js"

/**
 * Only the maker of an invite, or the founder of its channel, revokes it; and
 * only while subscribed to the channel.
 *
 * The maker is known in memory only, so after a restart the founder alone
 * revokes the invites made before it.
 */

let dir: string
let enclave: Enclave
let url: string
let home: ReturnType<typeof parseServerName>
const abertos: Cliente[] = []

async function start(samePort = 0): Promise<void> {
  const config: ServerConfig = {
    serverName: parseServerName("localhost"),
    bindHost: "127.0.0.1",
    bindPort: 0,
    dataDir: dir,
    databasePath: join(dir, "test.sqlite"),
    sfuPort: 0,
    sfuAnnouncedIp: "",
    retentionDays: 30,
    allowlist: [],
    turnUrls: [],
    turnSecret: "",
    turnTtl: 600,
    communityMode: false,
    commonRoom: "",
  }
  if (samePort) config.serverName = parseServerName(`localhost:${samePort}`)
  enclave = await buildServer(config)
  await enclave.app.listen({ host: "127.0.0.1", port: samePort })
  const port = (enclave.app.server.address() as { port: number }).port
  home = parseServerName(`localhost:${port}`)
  config.serverName = home
  url = `ws://127.0.0.1:${port}/_enclave/gateway`
}

beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), "enclave-invite-revoke-"))
  await start()
}, 30_000)
afterEach(() => {
  for (const cliente of abertos.splice(0)) cliente.fechar()
})
afterAll(async () => {
  await enclave?.close()
  rmSync(dir, { recursive: true, force: true })
})

type Identity = ReturnType<typeof generateIdentity>

async function connect(identity: Identity): Promise<Cliente> {
  const client = await Cliente.ligar(url, identity)
  abertos.push(client)
  return client
}

async function founded(founder: Cliente, idFounder: Identity) {
  const channel = moradaDeSala(home)
  const group = await createChannel(idFounder, channel)
  founder.enviar({ t: "channel.subscribe", channels: [channel] })
  founder.enviar({ t: "channel.send", channel, kind: "application", ciphertext: toBase64(new Uint8Array(64).fill(5)) })
  await founder.proximoDe("channel.event")
  return { channel, group }
}

async function makeInvite(client: Cliente, channel: string): Promise<string> {
  const invite = conviteComProva()
  client.enviar({ t: "invite.create", channel, ...invite.criar, expiresAt: null, maxUses: null })
  await client.proximoDe("invite.created")
  return invite.criar.codeHash
}

async function listed(client: Cliente, channel: string): Promise<string[]> {
  client.enviar({ t: "invite.list", channel })
  return (await client.proximoDe("invite.list.result")).invites.map((i) => i.codeHash)
}

async function revoke(client: Cliente, codeHash: string): Promise<void> {
  client.enviar({ t: "invite.revoke", codeHash })
  await client.ateAoPong()
}

describe("who may revoke an invite", () => {
  it("a member does not revoke another account's invite; the maker and the founder do", async () => {
    const idA = generateIdentity(home)
    const idB = generateIdentity(home)
    const a = await connect(idA)
    const b = await connect(idB)
    const { channel } = await founded(a, idA)
    enclave.store.subscribe(channel, idB.address)

    const ofA = await makeInvite(a, channel)
    await revoke(b, ofA)
    expect(await listed(a, channel)).toContain(ofA)

    const ofB = await makeInvite(b, channel)
    await revoke(b, ofB)
    expect(await listed(a, channel)).not.toContain(ofB)

    const ofB2 = await makeInvite(b, channel)
    await revoke(a, ofB2)
    expect(await listed(a, channel)).not.toContain(ofB2)
  })

  it("a member cannot become the maker of an invite that already exists by sending its hash again", async () => {
    const idA = generateIdentity(home)
    const idB = generateIdentity(home)
    const a = await connect(idA)
    const b = await connect(idB)
    const { channel } = await founded(a, idA)
    enclave.store.subscribe(channel, idB.address)
    const invite = conviteComProva()
    a.enviar({ t: "invite.create", channel, ...invite.criar, expiresAt: null, maxUses: null })
    await a.proximoDe("invite.created")
    b.enviar({ t: "invite.create", channel, ...invite.criar, expiresAt: null, maxUses: null })
    await b.ateAoPong()
    await revoke(b, invite.criar.codeHash)
    expect(await listed(a, channel)).toContain(invite.criar.codeHash)
  })

  it("an account with only a Welcome left in the channel revokes nothing", async () => {
    const idA = generateIdentity(home)
    const idC = generateIdentity(home)
    const a = await connect(idA)
    const { channel, group } = await founded(a, idA)
    const [pkg] = await generateKeyPackages(idC, 1)
    if (!pkg) throw new Error("no key package")
    const admission = await addMembers(group, [pkg.publicPackage])
    a.enviar({ t: "channel.send", channel, kind: "handshake", ciphertext: toBase64(admission.commit) })
    await a.proximoDe("channel.event")
    if (!admission.welcome) throw new Error("no Welcome")
    a.enviar({ t: "channel.send", channel, kind: "welcome", ciphertext: toBase64(admission.welcome), recipient: idC.address })
    await a.ateAoPong()
    expect(enclave.store.hasWelcomeFor(channel, idC.address)).toBe(true)
    const ofA = await makeInvite(a, channel)
    const c = await connect(idC)
    await revoke(c, ofA)
    expect(await listed(a, channel)).toContain(ofA)
  })

  it("after a restart only the founder revokes the invites made before it", async () => {
    const idA = generateIdentity(home)
    const idB = generateIdentity(home)
    let a = await connect(idA)
    let b = await connect(idB)
    const { channel } = await founded(a, idA)
    enclave.store.subscribe(channel, idB.address)
    const ofB = await makeInvite(b, channel)
    a.fechar()
    b.fechar()
    const port = (enclave.app.server.address() as { port: number }).port
    await enclave.close()
    // The same port: the accounts and the channel carry the server's name.
    await start(port)
    a = await connect(idA)
    b = await connect(idB)
    await revoke(b, ofB)
    expect(await listed(a, channel)).toContain(ofB)
    await revoke(a, ofB)
    expect(await listed(a, channel)).not.toContain(ofB)
  })
})
