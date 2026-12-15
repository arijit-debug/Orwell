/**
 * Error 384 for a founder alone on the newest version, across versions.
 *   npm run build
 *   E2E_CORE_1410=<built worktree at 1.4.10> node scripts/e2e-error-384-own-devices.mjs
 *
 * The invite-link gate reads the leaves of the founder and of every administrator: each
 * must declare the invite-link capability (in the leaves since 1.4.11). A leaf says what the
 * client that WROTE it could do. Before this fix nothing wrote it again: every commit copies
 * the capabilities of the leaf it replaces, and the key packages an older version published
 * stayed on the server. So "Make public" answered Error 384 to a founder who was alone
 * in the community and on the newest version.
 *
 * Core sessions in Node on one disposable server, the old core loaded from a built worktree
 * (the harness of `e2e-invite-link-mixed.mjs`). The cases:
 *  1. Alone, on this version: Make public works.
 *  2. A community founded on 1.4.10, with a plain member still on 1.4.10. The founder updates:
 *     Make public works (the founder's device writes its leaf again), and the old member
 *     follows the renewal commit and still reads and writes.
 *  3. The founder has a second device on 1.4.10, offline. A new community: the refusal is
 *     Error 393 ("a device of this account"), with that device's key. The founder revokes
 *     the device: Make public works.
 *  4. The founder's second device WAS on 1.4.10 and updated. It connects once: its key
 *     packages on the server are replaced, a new community seats it with a current leaf,
 *     and the community made while it was old is healed by its own renewal.
 *  5. A second administrator, another account, on 1.4.10: Error 384 still shows (the gate
 *     keeps its purpose). That administrator updates and connects: the gate opens.
 */
import { existsSync } from "node:fs"
import { join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import * as current from "@enclave/client-core"
import { moradaDeSala } from "@enclave/protocol"
import { consultar, verificador } from "./fase7-comum.mjs"
import { levantarServidor } from "./servidor-descartavel.mjs"

const OLD_DIR = resolve(process.env.E2E_CORE_1410 ?? fileURLToPath(new URL("../../core-1410", import.meta.url)))
if (!existsSync(join(OLD_DIR, "packages/client-core/dist/index.js"))) {
  console.error("E2E_CORE_1410 must name a built worktree of 1.4.10.")
  process.exit(2)
}
const novo = { label: "this core", mod: current }
const antigo = { label: "1.4.10", mod: await import(pathToFileURL(join(OLD_DIR, "packages/client-core/dist/index.js")).href) }

const OWN_DEVICE = "a device of this account cannot check invite links yet"
const AN_ADMINISTRATOR = "an administrator's device cannot check invite links yet"
const PASSPHRASE = "frase-passe-de-teste"

const { check, resumo } = verificador()
const PORTS = { frente: Number(process.env.E2E_PORTA_DA_FRENTE ?? 8798), servidor: Number(process.env.E2E_PORTA_DO_SERVIDOR ?? 8799) }
const open = []
const srv = await levantarServidor({ ...PORTS, etiqueta: "error-384", env: { ENCLAVE_EXPLORAR: "on" } })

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
const hears = (account, channel, body) => (account.vault.contents.history?.[channel] ?? []).some((e) => e.payload?.t === "message" && e.payload.body === body)

async function account(core, name, descricao = { tipo: "windows", cliente: "Chrome" }) {
  const backend = new MemoryVaultBackend()
  const vault = new core.mod.Vault(backend)
  await vault.create(PASSPHRASE)
  const session = new core.mod.Session(vault, { armazem: new core.mod.ArmazemEmMemoria(), descricaoDoAparelho: descricao })
  const identity = await session.createIdentity(srv.NOME)
  await session.escolherSalaComum?.(false)
  await session.connect()
  open.push(session)
  await session.updateProfile({ displayName: name, donations: [] })
  return { name, core, session, vault, backend, address: identity.address, descricao }
}

function pairPhase(session, phase, ms = 30_000) {
  return new Promise((ok, fail) => {
    const timer = setTimeout(() => {
      off()
      fail(new Error(`pairing never reached ${phase}`))
    }, ms)
    const off = session.on("pair", (event) => {
      if (event.fase === phase) {
        clearTimeout(timer)
        off()
        ok(event)
      } else if (event.fase === "falhou") {
        clearTimeout(timer)
        off()
        fail(new Error(`pairing failed: ${event.razao}`))
      }
    })
  })
}

/** A second device of `host`'s account, on `core`, paired by link. */
async function pairDevice(host, core, descricao = { tipo: "mac", cliente: "Orwell app" }) {
  const backend = new MemoryVaultBackend()
  const vault = new core.mod.Vault(backend)
  await vault.create(PASSPHRASE)
  const session = new core.mod.Session(vault, { armazem: new core.mod.ArmazemEmMemoria(), descricaoDoAparelho: descricao })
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
  open.push(session)
  session.concluirEmparelhamento()
  await done
  return { name: `${host.name} (second device)`, core, session, vault, backend, address: identity.address, descricao }
}

/** The same device after it updates: the same vault, opened by this core. */
async function update(device) {
  device.session.disconnect()
  await wait(500)
  const vault = new current.Vault(device.backend)
  await vault.unlock(PASSPHRASE)
  const session = new current.Session(vault, { armazem: new current.ArmazemEmMemoria(), descricaoDoAparelho: device.descricao })
  session.loadIdentity()
  await session.connect()
  open.push(session)
  return { ...device, core: novo, session, vault }
}

async function found(who, name) {
  const canal = moradaDeSala(srv.NOME)
  await who.session.createSpace(canal, [], name)
  await until(() => who.session.founderOf(canal) === who.address, 30_000)
  return canal
}

/** How many key packages of this account the server gave out: a seat of the second device takes one. */
const claimed = (who) => consultar(srv.base, "SELECT count(*) AS n FROM key_packages WHERE address = ? AND claimed = 1", who.address)[0].n
const makePublic = (who, canal) =>
  who.session.explore().publish(canal, { description: "Barro, rodas e fornos a lenha." }).then(
    () => ({ ok: true }),
    (e) => ({ ok: false, key: e?.message, devices: e?.cause?.devices ?? [] }),
  )
const listed = async (who, canal) => (await who.session.explore().index()).listings.some((l) => l.canal === canal)

try {
  // ------------------------------------------------------------ 1. alone, on this version
  console.log("\n=== 1. alone, on this version ===")
  const rui = await account(novo, "Rui")
  check("the server has Explore", await until(() => rui.session.explore().available(), 10_000))
  const olaria = await found(rui, "Olaria")
  let r = await makePublic(rui, olaria)
  check(`1: Make public works (${r.key ?? "published"})`, r.ok && (await listed(rui, olaria)))

  // ------------------------------------------------------------ 2. founded on 1.4.10, the founder updates
  console.log("\n=== 2. a community founded on 1.4.10; the founder updates ===")
  let ana = await account(antigo, "Ana")
  const bruno = await account(antigo, "Bruno")
  const cafe = await found(ana, "Café")
  await ana.session.seat(cafe, bruno.address)
  check("2: Bruno (1.4.10, plain member) is seated", await until(() => bruno.session.channels.includes(cafe)))
  ana = await update(ana)
  check("2: the updated founder still has the community", await until(() => ana.session.channels.includes(cafe)))
  r = await makePublic(ana, cafe)
  check(`2: Make public works after the update (${r.key ?? "published"})`, r.ok && (await listed(ana, cafe)))
  check("2: the gate is open", ana.session.inviteLinks().gateOpen(cafe))
  await ana.session.send(cafe, line("after the renewal"))
  check("2: Bruno (1.4.10) follows the renewal commit and reads Ana", await until(() => hears(bruno, cafe, "after the renewal")))
  await bruno.session.send(cafe, line("still here"))
  check("2: Ana reads Bruno (1.4.10)", await until(() => hears(ana, cafe, "still here")))

  // ------------------------------------------------------------ 3. an old device of the founder's own account
  console.log("\n=== 3. the founder's second device is on 1.4.10 and offline ===")
  const sara = await account(novo, "Sara")
  let mac = await pairDevice(sara, antigo)
  await wait(3_000)
  mac.session.disconnect()
  const macKey = (await sara.session.aparelhosDaConta())?.find((a) => !a.esteAparelho)?.deviceKey
  check("3: Sara's account has the second device", typeof macKey === "string")
  const horta = await found(sara, "Horta")
  check("3: the old device is seated in the new community (two leaves of Sara)", await until(() => (sara.session.inviteLinks().gateBlockers(horta) ?? []).length === 1, 30_000))
  r = await makePublic(sara, horta)
  check(`3: the refusal is Error 393, a device of this account (${r.key ?? "published"})`, !r.ok && r.key === OWN_DEVICE)
  check("3: and it names the old device, not this one", r.devices.length === 1 && r.devices[0] === macKey, JSON.stringify(r.devices))
  const link = await sara.session.inviteLinks().create(horta, { origin: "https://orwell.example/app" }).then(() => "made", (e) => e?.message)
  check(`3: an invite link gets the same refusal (${link})`, link === OWN_DEVICE)
  await sara.session.revokeDevice(macKey)
  check("3: after Sara revokes the device, the gate is open", await until(() => sara.session.inviteLinks().gateOpen(horta), 30_000))
  r = await makePublic(sara, horta)
  check(`3: and Make public works (${r.key ?? "published"})`, r.ok && (await listed(sara, horta)))

  // ------------------------------------------------------------ 4. the second device updates
  console.log("\n=== 4. the founder's second device was on 1.4.10 and updates ===")
  const tiago = await account(novo, "Tiago")
  let tel = await pairDevice(tiago, antigo, { tipo: "iphone", cliente: "Safari" })
  await wait(3_000)
  tel.session.disconnect()
  const lagar = await found(tiago, "Lagar")
  check("4: the old device is seated with an old leaf", await until(() => (tiago.session.inviteLinks().gateBlockers(lagar) ?? []).length === 1, 30_000))
  r = await makePublic(tiago, lagar)
  check(`4: while it is old, Error 393 (${r.key ?? "published"})`, !r.ok && r.key === OWN_DEVICE)
  tel = await update(tel)
  check("4: the updated device renews its own leaf in the community it was seated in", await until(() => tiago.session.inviteLinks().gateOpen(lagar), 60_000))
  r = await makePublic(tiago, lagar)
  check(`4: and Make public works there (${r.key ?? "published"})`, r.ok)
  tel.session.disconnect()
  const antes = claimed(tiago)
  const moinho = await found(tiago, "Moinho")
  check("4: a NEW community seats the updated device while it is offline", await until(() => claimed(tiago) > antes, 30_000))
  await wait(3_000)
  check("4: from a current key package: no leaf of Tiago closes the gate", (tiago.session.inviteLinks().gateBlockers(moinho) ?? [null]).length === 0)
  r = await makePublic(tiago, moinho)
  check(`4: Make public works in the new community (${r.key ?? "published"})`, r.ok)

  // ------------------------------------------------------------ 5. another administrator on 1.4.10
  console.log("\n=== 5. a second administrator, another account, on 1.4.10 ===")
  const eva = await account(novo, "Eva")
  let gil = await account(antigo, "Gil")
  const forno = await found(eva, "Forno")
  await eva.session.seat(forno, gil.address)
  check("5: Gil (1.4.10) is seated", await until(() => gil.session.channels.includes(forno)))
  r = await makePublic(eva, forno)
  check(`5: with Gil a plain member, Make public works (${r.key ?? "published"})`, r.ok)
  await eva.session.assignRoles(forno, gil.address, ["admin"])
  check("5: Eva knows Gil is an administrator", await until(() => eva.session.rolesFor(forno, gil.address).includes("admin")))
  const recusa = await eva.session.inviteLinks().create(forno, { origin: "https://orwell.example/app" }).then(() => "made", (e) => e?.message)
  check(`5: Error 384 still shows with an old administrator (${recusa})`, recusa === AN_ADMINISTRATOR)
  check("5: the gate is closed", eva.session.inviteLinks().gateOpen(forno) === false)
  gil = await update(gil)
  check("5: Gil updates and connects: his device renews its leaf and the gate opens", await until(() => eva.session.inviteLinks().gateOpen(forno), 60_000))
  const depois = await eva.session.inviteLinks().create(forno, { origin: "https://orwell.example/app" }).then((u) => (u.includes("/l/") ? "made" : u), (e) => e?.message)
  check(`5: and Eva makes an invite link (${depois})`, depois === "made")
} finally {
  for (const s of open.splice(0)) s.disconnect()
  await srv.fechar()
}
process.exit(resumo() ? 0 : 1)
