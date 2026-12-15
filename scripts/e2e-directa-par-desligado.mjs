/**
 * Erro 612 (14/12/2026): a direct to a friend who is offline, across versions.
 *
 *   npx tsc -b
 *   E2E_CORE_1412=<worktree at 1.4.12, built> E2E_CORE_1413=<worktree at bedb5260, built> \
 *     E2E_WEB_DIST=<any built apps/web/dist> node scripts/e2e-directa-par-desligado.mjs
 *
 * 612 is `#esperarSePerdeuAEstreia`: the server says the direct is ours and
 * already used, the device has no group for it, and nobody online seats it
 * again. On 1.4.13 `openDirect` threw, and the person could not write to a
 * friend who was offline. Each round runs on a fresh server, with Ana (the
 * founder of the direct) on one core and Carla (the friend) on another:
 *
 *  R0. A direct in use, Carla online: Ana writes from her computer and from a
 *      second device, and Carla reads both.
 *  R1. A direct never used, Carla offline: Ana opens it and writes; Carla reads
 *      when she connects.
 *  R2. Ana's computer forgot the direct, Carla online: it opens again, and Carla
 *      reads.
 *  R3. Ana's computer forgot the direct, Carla offline: it opens (no 612), the
 *      message waits, and goes out when Carla connects and seats the computer.
 *  R4. Ana's second device forgot the direct, Carla offline, the computer online:
 *      the computer seats its sibling (this core), the message goes out, and
 *      Carla reads it when she connects.
 *  R5. As R3, with Carla offline until Ana's device spent the three seat requests
 *      of the server's back-off: the request sent when Carla connects still goes
 *      out (1.4.14), and the held message is delivered in seconds.
 * With Ana on an old core (1.4.12, or production 1.4.13), R3 and R4 check that the
 * old app still says Erro 612: the rounds reproduce the bug in the field.
 *
 * The send is driven as the interface does: a send held with the 612 key waits,
 * and goes out when the direct is in the channel list again (`useOutbox`).
 *
 * ALL LOCAL AND DISPOSABLE: ports 8778 and 8779 (`E2E_PORTA_DA_FRENTE`,
 * `E2E_PORTA_DO_SERVIDOR`), one server per round, 127.0.0.1 only.
 */
import { existsSync } from "node:fs"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import * as current from "@enclave/client-core"
import { verificador } from "./fase7-comum.mjs"
import { levantarServidor } from "./servidor-descartavel.mjs"

const PORTS = { frente: Number(process.env.E2E_PORTA_DA_FRENTE ?? 8778), servidor: Number(process.env.E2E_PORTA_DO_SERVIDOR ?? 8779) }
const ESPERA_612 = "this conversation is waiting for the other person"

const cores = { atual: { label: "this core", mod: current } }
for (const [version, variavel] of [["1.4.12", "E2E_CORE_1412"], ["1.4.13", "E2E_CORE_1413"]]) {
  const dir = process.env[variavel]
  if (!dir) continue
  const ficheiro = join(resolve(dir), "packages/client-core/dist/index.js")
  if (!existsSync(ficheiro)) {
    console.error(`${variavel} must name a built worktree of ${version}`)
    process.exit(2)
  }
  cores[version] = { label: version, mod: await import(pathToFileURL(ficheiro).href) }
}
// Short waits on every core: the rounds measure who answers, not the clock.
for (const core of Object.values(cores)) {
  core.mod.Session.ESPERA_DA_ESTREIA_MS = 3_000
  core.mod.Session.ESPERA_PELO_WELCOME_A_CAMINHO_MS = 500
}

const { check, resumo } = verificador()
const abertas = []
let srv = null

class MemoryVaultBackend {
  bytes = null
  supportsOsProtection = false
  async read() {
    return this.bytes
  }
  async write(bytes) {
    this.bytes = bytes
  }
  async clear() {
    this.bytes = null
  }
}

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function until(predicate, ms = 60_000, step = 200) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await Promise.resolve().then(predicate).catch(() => false)) return true
    await wait(step)
  }
  return false
}

const line = (body) => ({ t: "message", id: crypto.randomUUID(), sentAt: Date.now(), body, attachments: [], links: [], mentions: [] })
const reads = (who, channel, body) => who.session.history(channel).some((e) => e.payload?.t === "message" && e.payload.body === body)

async function account(core, name) {
  const vault = new core.mod.Vault(new MemoryVaultBackend())
  await vault.create("frase-passe-de-teste")
  const session = new core.mod.Session(vault, { armazem: new core.mod.ArmazemEmMemoria() })
  const identity = await session.createIdentity(srv.NOME)
  await session.escolherSalaComum?.(true)
  await session.connect()
  abertas.push(session)
  await session.updateProfile({ displayName: name, donations: [] })
  return { name, core, session, vault, address: identity.address }
}

function pairPhase(session, phase, ms = 30_000) {
  return new Promise((ok, falha) => {
    const timer = setTimeout(() => {
      off()
      falha(new Error(`pairing never reached ${phase}`))
    }, ms)
    const off = session.on("pair", (event) => {
      if (event.fase === phase) {
        clearTimeout(timer)
        off()
        ok(event)
      } else if (event.fase === "falhou") {
        clearTimeout(timer)
        off()
        falha(new Error(`pairing failed: ${event.razao}`))
      }
    })
  })
}

async function pairDevice(host, core) {
  const vault = new core.mod.Vault(new MemoryVaultBackend())
  await vault.create("frase-do-aparelho")
  const session = new core.mod.Session(vault, { armazem: new core.mod.ArmazemEmMemoria() })
  const sasHost = pairPhase(host.session, "sas")
  const { link } = await host.session.emparelharComoAnfitriao()
  const sasGuest = pairPhase(session, "sas")
  session.emparelharComoConvidado(link)
  await Promise.all([sasHost, sasGuest])
  const certificate = pairPhase(session, "certificado")
  const done = pairPhase(host.session, "concluido", 60_000)
  await session.confirmarSas()
  await host.session.confirmarSas()
  await certificate
  const identity = session.loadIdentity()
  await session.connect()
  abertas.push(session)
  session.concluirEmparelhamento()
  await done
  return { name: `${host.name} (second device)`, core, session, vault, address: identity.address }
}

/** Friends with a direct in use, as the founder's friends are. */
async function friends(ana, carla) {
  const dm = await ana.session.openDirect(carla.address)
  await until(() => carla.session.channels.includes(dm), 30_000)
  await ana.session.sendFriendRequest(dm)
  await until(() => carla.session.friendTies().get(ana.address)?.link === "pedido-recebido", 30_000)
  await carla.session.acceptFriend(dm, ana.address)
  await until(() => ana.session.friendTies().get(carla.address)?.link === "amigos", 30_000)
  return dm
}

/** `openDirect`, telling a 612 apart from any other error. */
async function abrir(who, peer) {
  try {
    return { canal: await who.session.openDirect(peer.address), erro: null }
  } catch (erro) {
    return { canal: null, erro: erro.message === ESPERA_612 ? "Erro 612" : erro.message }
  }
}

/** A send as the interface makes it: held on the 612 key, sent when the direct has a group again. */
async function enviarComoAInterface(who, canal, body, ms = 90_000) {
  try {
    await who.session.send(canal, line(body))
    return "sent"
  } catch (erro) {
    if (erro.message !== ESPERA_612) return `failed: ${erro.message}`
  }
  if (!(await until(() => who.session.channels.includes(canal), ms))) return "held, never sent"
  await who.session.send(canal, line(body))
  return "held, then sent"
}

async function ronda(nome, corpo) {
  console.log(`\n== ${nome}`)
  srv = await levantarServidor({ ...PORTS, etiqueta: "erro-612", ...(process.env.E2E_WEB_DIST ? { dist: process.env.E2E_WEB_DIST } : {}) })
  try {
    await corpo()
  } catch (erro) {
    check(`${nome}: no exception`, false, erro.message)
  } finally {
    for (const s of abertas.splice(0)) s.disconnect()
    srv.fechar()
    await wait(500)
  }
}

const pares = [
  ["atual", "atual"],
  ...(cores["1.4.12"] ? [["atual", "1.4.12"], ["1.4.12", "atual"]] : []),
  ...(cores["1.4.13"] ? [["atual", "1.4.13"], ["1.4.13", "atual"]] : []),
]

for (const [deAna, deCarla] of pares) {
  const A = cores[deAna]
  const C = cores[deCarla]
  const rotulo = `Ana ${A.label}, Carla ${C.label}`

  await ronda(`R0 ${rotulo}: in use, Carla online, from the computer and a second device`, async () => {
    const ana = await account(A, "Ana")
    const carla = await account(C, "Carla")
    const dm = await friends(ana, carla)
    const segundo = await pairDevice(ana, A)
    await until(() => segundo.session.channels.includes(dm), 60_000)
    const doComputador = await abrir(ana, carla)
    check(`R0 ${rotulo}: the computer opens`, doComputador.canal === dm, doComputador.erro ?? "")
    check(`R0 ${rotulo}: the computer sends`, (await enviarComoAInterface(ana, dm, "r0 computador")) === "sent")
    const doSegundo = await abrir(segundo, carla)
    check(`R0 ${rotulo}: the second device opens`, doSegundo.canal === dm, doSegundo.erro ?? "")
    check(`R0 ${rotulo}: the second device sends`, (await enviarComoAInterface(segundo, dm, "r0 segundo")) === "sent")
    check(`R0 ${rotulo}: Carla reads both`, await until(() => reads(carla, dm, "r0 computador") && reads(carla, dm, "r0 segundo"), 30_000))
  })

  await ronda(`R1 ${rotulo}: never used, Carla offline`, async () => {
    const ana = await account(A, "Ana")
    const carla = await account(C, "Carla")
    carla.session.disconnect()
    const aberta = await abrir(ana, carla)
    check(`R1 ${rotulo}: opens`, aberta.canal !== null, aberta.erro ?? "")
    if (!aberta.canal) return
    check(`R1 ${rotulo}: sends`, (await enviarComoAInterface(ana, aberta.canal, "r1")) === "sent")
    await carla.session.connect()
    check(`R1 ${rotulo}: Carla reads when she connects`, await until(() => reads(carla, aberta.canal, "r1"), 60_000))
  })

  await ronda(`R2 ${rotulo}: the computer forgot the direct, Carla online`, async () => {
    const ana = await account(A, "Ana")
    const carla = await account(C, "Carla")
    const dm = await friends(ana, carla)
    await ana.session.forgetChannel(dm)
    const aberta = await abrir(ana, carla)
    check(`R2 ${rotulo}: opens`, aberta.canal === dm, aberta.erro ?? "")
    const envio = await enviarComoAInterface(ana, dm, "r2")
    check(`R2 ${rotulo}: sends`, envio === "sent" || envio === "held, then sent", envio)
    check(`R2 ${rotulo}: Carla reads`, await until(() => reads(carla, dm, "r2"), 30_000))
  })

  await ronda(`R3 ${rotulo}: the computer forgot the direct, Carla offline`, async () => {
    const ana = await account(A, "Ana")
    const carla = await account(C, "Carla")
    const dm = await friends(ana, carla)
    carla.session.disconnect()
    await ana.session.forgetChannel(dm)
    const aberta = await abrir(ana, carla)
    // An old core is the field as it is: it still says Erro 612 here. This proves the round reproduces it.
    if (A !== cores.atual) {
      check(`R3 ${rotulo}: the old core says Erro 612 (the bug in the field)`, aberta.erro === "Erro 612", aberta.erro ?? "opened")
      return
    }
    check(`R3 ${rotulo}: opens with Carla offline (no Erro 612)`, aberta.canal === dm, aberta.erro ?? "")
    if (!aberta.canal) return
    const envio = enviarComoAInterface(ana, dm, "r3")
    await wait(2_000)
    await carla.session.connect()
    check(`R3 ${rotulo}: the held message goes out when Carla connects`, (await envio) === "held, then sent")
    check(`R3 ${rotulo}: Carla reads`, await until(() => reads(carla, dm, "r3"), 30_000))
  })

  await ronda(`R4 ${rotulo}: the second device forgot the direct, Carla offline, the computer online`, async () => {
    const ana = await account(A, "Ana")
    const carla = await account(C, "Carla")
    const dm = await friends(ana, carla)
    const segundo = await pairDevice(ana, A)
    await until(() => segundo.session.channels.includes(dm), 60_000)
    carla.session.disconnect()
    await segundo.session.forgetChannel(dm)
    const aberta = await abrir(segundo, carla)
    // An old core is the field as it is: it still says Erro 612 here. This proves the round reproduces it.
    if (A !== cores.atual) {
      check(`R4 ${rotulo}: the old core says Erro 612 (the bug in the field)`, aberta.erro === "Erro 612", aberta.erro ?? "opened")
      return
    }
    check(`R4 ${rotulo}: opens with Carla offline (no Erro 612)`, aberta.canal === dm, aberta.erro ?? "")
    if (!aberta.canal) return
    const pelaIrma = await until(() => segundo.session.channels.includes(dm), 45_000)
    check(`R4 ${rotulo}: the computer seats its sibling with Carla offline`, pelaIrma)
    const envio = enviarComoAInterface(segundo, dm, "r4")
    await wait(2_000)
    await carla.session.connect()
    const resultado = await envio
    check(`R4 ${rotulo}: the message goes out`, resultado === "sent" || resultado === "held, then sent", resultado)
    check(`R4 ${rotulo}: Carla reads`, await until(() => reads(carla, dm, "r4"), 60_000))
  })

  /*
    R5 (1.4.14). Carla stays offline until Ana's device has spent the three seat requests
    the server's back-off allows (A-076). Requests nobody heard no longer count, so the one
    sent when Carla connects goes out and seats Ana: seconds, not the next scheduled request.
  */
  if (A === cores.atual) {
    await ronda(`R5 ${rotulo}: the computer forgot the direct, Carla offline past the three seat requests`, async () => {
      const ana = await account(A, "Ana")
      const carla = await account(C, "Carla")
      const dm = await friends(ana, carla)
      carla.session.disconnect()
      await ana.session.forgetChannel(dm)
      const aberta = await abrir(ana, carla)
      check(`R5 ${rotulo}: opens with Carla offline (no Erro 612)`, aberta.canal === dm, aberta.erro ?? "")
      if (!aberta.canal) return
      const envio = enviarComoAInterface(ana, dm, "r5", 30_000)
      // Two requests went out while it opened; the pass sends the third. Nobody hears any of them.
      await ana.session.sincronizarAgora()
      await wait(1_500)
      const quando = Date.now()
      await carla.session.connect()
      const resultado = await envio
      const demorou = Date.now() - quando
      check(`R5 ${rotulo}: the held message goes out when Carla connects`, resultado === "held, then sent", resultado)
      check(`R5 ${rotulo}: within 20 s of Carla connecting`, demorou < 20_000, `${demorou} ms`)
      check(`R5 ${rotulo}: Carla reads`, await until(() => reads(carla, dm, "r5"), 30_000))
    })
  }
}

process.exit(resumo() ? 0 : 1)
