/**
 * Deleting posts in feed rooms (1.4.14) with older cores on the same server.
 *
 *   npx tsc -b
 *   E2E_CORE_1412=<built worktree at release-1.4.12> E2E_CORE_1413=<built worktree at release-1.4.13> \
 *     node scripts/e2e-delete-posts-mixed-versions.mjs
 *   E2E_VERSOES=1.4.13 ...      (the old versions to run; default "1.4.12,1.4.13")
 *
 * The old cores come by environment, as folders on disk (see the header of
 * `e2e-mixed-versions.mjs`): this script loads `<dir>/packages/client-core/dist/index.js`.
 *
 * The delete is the `redact` every core already parses: nothing new on the
 * wire. What this proves, for each old version:
 *
 * Community feed room (MLS). Ana founds on THIS core, Carla moderates on THIS
 * core, Bruno is a member on the OLD core.
 *  1. Bruno's old app posts; Carla deletes it; this core stops drawing it.
 *  2. Ana posts and deletes her own post; this core stops drawing it.
 *  3. What the old app shows: its own fold (from the old dist) on its own
 *     history. Expected: it still draws both posts (it does not know deletes in
 *     feed rooms); it is recorded, not asserted as a failure.
 *  4. The old app is not deaf: lines both ways in a text room afterwards, and
 *     after a reload its vault still opens and holds the channel.
 *  5. An author's tombstone from the old app (its `deleteMessage` on the post
 *     id) is honoured by this core.
 * Same room, founder on the OLD core: a member on this core deletes their own
 * post; a third account on this core stops drawing it; the old founder is not deaf.
 *
 * Official community (public room, `ENCLAVE_SALA_PUBLICA=on`). Ana founds on
 * THIS core; Bruno joins on the OLD core.
 *  6. Ana posts; the old app has it. Ana deletes it: the server drops the row;
 *     the old app keeps its copy (recorded); a fresh account on the old core,
 *     joining afterwards, never receives the post.
 *  7. The old app forging a delete of Ana's post is refused by the server, and
 *     the old app keeps working (reads Ana's next line).
 *
 * ALL LOCAL AND DISPOSABLE: `servidor-descartavel.mjs`, ports 8810 and 8811
 * (`E2E_PORTA_DA_FRENTE`, `E2E_PORTA_DO_SERVIDOR`), one server per round.
 */
import { existsSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { pathToFileURL } from "node:url"
import { DatabaseSync } from "node:sqlite"
import * as current from "@enclave/client-core"
import { moradaDeSala } from "@enclave/protocol"
import { verificador } from "./fase7-comum.mjs"
import { levantarServidor } from "./servidor-descartavel.mjs"

const VERSIONS = (process.env.E2E_VERSOES ?? "1.4.12,1.4.13").split(",").map((v) => v.trim()).filter(Boolean)
const OLD = VERSIONS.map((version) => [version, process.env[`E2E_CORE_${version.replace(/\./g, "")}`]])
for (const [version, dir] of OLD) {
  if (!dir || !existsSync(join(resolve(dir), "packages/client-core/dist/index.js"))) {
    console.error(`E2E_CORE_${version.replace(/\./g, "")} must name a built worktree of ${version}.`)
    process.exit(2)
  }
}

const { check, resumo } = verificador()
const PORTS = { frente: Number(process.env.E2E_PORTA_DA_FRENTE ?? 8810), servidor: Number(process.env.E2E_PORTA_DO_SERVIDOR ?? 8811) }
const open = []
let srv = null
const notes = []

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

const THIS_VERSION = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8")).version
const cores = { current: { label: THIS_VERSION, mod: current } }
for (const [version, dir] of OLD) cores[version] = { label: version, mod: await import(pathToFileURL(join(resolve(dir), "packages/client-core/dist/index.js")).href) }

async function account(core, name, server, { salaComum = true } = {}) {
  const backend = new MemoryVaultBackend()
  const vault = new core.mod.Vault(backend)
  await vault.create("frase-passe-de-teste")
  const armazem = new core.mod.ArmazemEmMemoria()
  const session = new core.mod.Session(vault, { armazem })
  const identity = await session.createIdentity(server.NOME)
  await session.escolherSalaComum?.(salaComum)
  await session.connect()
  open.push(session)
  await session.updateProfile({ displayName: name, donations: [] })
  return { name: `${name} (${core.label})`, core, session, vault, backend, armazem, address: identity.address }
}

/** The same device after a reload, on its own core. */
async function reload(account) {
  await account.session.flush()
  account.session.disconnect()
  const vault = new account.core.mod.Vault(account.backend)
  await vault.unlock("frase-passe-de-teste")
  const session = new account.core.mod.Session(vault, { armazem: account.armazem })
  session.loadIdentity()
  await session.connect()
  open.push(session)
  return { ...account, session, vault }
}

async function befriend(a, b) {
  const dm = await a.session.openDirect(b.address)
  await until(() => b.session.channels.includes(dm), 30_000)
  await a.session.sendFriendRequest(dm)
  await until(() => b.session.friendTies().get(a.address)?.link === "pedido-recebido", 30_000)
  await b.session.acceptFriend(dm, a.address)
  return until(() => a.session.friendTies().get(b.address)?.link === "amigos")
}

const line = (body, room) => ({ t: "message", id: crypto.randomUUID(), sentAt: Date.now(), body, attachments: [], links: [], mentions: [], ...(room ? { room } : {}) })
const hears = (account, channel, body) => account.session.history(channel).some((e) => e.payload?.t === "message" && e.payload.body === body)

/** The post ids of a room as THAT account's own core draws them. */
function drawn(account, channel, room) {
  const { dobrarSalaDeFeed, publicacoesDaSala } = account.core.mod
  const entries = account.session.history(channel)
  const may = (who, power) => account.session.permissoesEm(channel, who, { sala: room }).includes(power)
  return publicacoesDaSala(entries, room, dobrarSalaDeFeed(entries, may), { veEscondidas: true }).map((p) => p.payload.id)
}

async function mlsRound(version) {
  const tag = `${version} community`
  console.log(`\n=== ${tag}: Ana and Carla on ${THIS_VERSION}, Bruno on ${version} ===`)
  srv = await levantarServidor({ ...PORTS, etiqueta: "apagar-mls" })
  const ana = await account(cores.current, "Ana", srv, { salaComum: false })
  const carla = await account(cores.current, "Carla", srv, { salaComum: false })
  let bruno = await account(cores[version], "Bruno", srv, { salaComum: false })
  check(`${tag}: friendships`, (await befriend(ana, bruno)) && (await befriend(ana, carla)))
  const channel = moradaDeSala(srv.NOME)
  await ana.session.createSpaceChannel(channel, "apagar")
  await until(() => ana.session.founderOf(channel) === ana.address, 30_000)
  await ana.session.upsertRoom(channel, { room: "mural", name: "mural", kind: "text", layout: "feed", position: 100 })
  await ana.session.upsertRoom(channel, { room: "texto", name: "texto", kind: "text", position: 200 })
  await ana.session.defineRole(channel, { role: "mods", name: "Mods", powers: ["moderar"], rank: 5 })
  for (const other of [bruno, carla]) await ana.session.seat(channel, other.address)
  check(`${tag}: everyone is seated`, await until(() => bruno.session.channels.includes(channel) && carla.session.channels.includes(channel)))
  await ana.session.assignRoles(channel, carla.address, ["mods"])
  check(`${tag}: Carla moderates, as everyone knows`, await until(() => [ana, bruno, carla].every((c) => c.session.permissoesEm(channel, carla.address, { sala: "mural" }).includes("moderar"))))
  check(`${tag}: everyone knows the feed room`, await until(() => [ana, bruno, carla].every((c) => c.session.roomsOf(channel).some((r) => r.room === "mural"))))

  // 1. The old app posts; the moderator on this core deletes it.
  const brunosPost = await bruno.session.postNaSala(channel, "mural", "do Bruno, app antiga")
  check(`${tag}: Ana and Carla draw the old app's post`, await until(() => drawn(ana, channel, "mural").includes(brunosPost) && drawn(carla, channel, "mural").includes(brunosPost)))
  check(`${tag}: Carla may delete it`, carla.session.mayDeletePost(channel, "mural", brunosPost))
  await carla.session.deletePostInRoom(channel, "mural", brunosPost)
  check(`${tag}: 1. this core stops drawing it (Ana)`, await until(() => !drawn(ana, channel, "mural").includes(brunosPost)))
  // 2. Ana deletes her own post.
  const anasPost = await ana.session.postNaSala(channel, "mural", "da Ana")
  check(`${tag}: the old app has Ana's post`, await until(() => bruno.session.history(channel).some((e) => e.payload?.id === anasPost)))
  await ana.session.deletePostInRoom(channel, "mural", anasPost)
  check(`${tag}: 2. this core stops drawing Ana's own deleted post (Carla)`, await until(() => !drawn(carla, channel, "mural").includes(anasPost)))
  check(`${tag}: the tombstones reached the old app`, await until(() => bruno.session.history(channel).filter((e) => e.payload?.t === "redact").length >= 2))
  // 3. What the old app shows (recorded).
  const oldDraws = drawn(bruno, channel, "mural")
  notes.push(`${tag}: the ${version} app still draws ${oldDraws.length} of the 2 deleted posts`)
  console.log(`  note ${notes.at(-1)}`)
  // 4. Not deaf, both ways, and after a reload.
  await ana.session.send(channel, line(`novo depois de apagar ${tag}`, "texto"))
  check(`${tag}: 4. the old app reads this core after the deletes`, await until(() => hears(bruno, channel, `novo depois de apagar ${tag}`)))
  await bruno.session.send(channel, line(`velho depois de apagar ${tag}`, "texto"))
  check(`${tag}: 4. this core reads the old app`, await until(() => hears(ana, channel, `velho depois de apagar ${tag}`)))
  bruno = await reload(bruno)
  check(`${tag}: 4. after a reload the old app holds the channel and the tombstones`, await until(() => bruno.session.channels.includes(channel) && bruno.session.history(channel).some((e) => e.payload?.t === "redact")))
  // 5. The author's tombstone from the old app.
  const brunosSecondPost = await bruno.session.postNaSala(channel, "mural", "outra do Bruno")
  check(`${tag}: this core draws Bruno's new post`, await until(() => drawn(ana, channel, "mural").includes(brunosSecondPost)))
  await bruno.session.deleteMessage(channel, brunosSecondPost)
  check(`${tag}: 5. this core honours the old app's own delete`, await until(() => !drawn(ana, channel, "mural").includes(brunosSecondPost) && !drawn(carla, channel, "mural").includes(brunosSecondPost)))

  for (const s of open.splice(0)) s.disconnect()
  srv.fechar()
  srv = null
  await wait(500)
}

async function oldFounderRound(version) {
  const tag = `${version} old founder`
  console.log(`\n=== ${tag}: Ana founds on ${version}, Bruno and Carla on ${THIS_VERSION} ===`)
  srv = await levantarServidor({ ...PORTS, etiqueta: "apagar-mls-fundador" })
  const ana = await account(cores[version], "Ana", srv, { salaComum: false })
  const bruno = await account(cores.current, "Bruno", srv, { salaComum: false })
  const carla = await account(cores.current, "Carla", srv, { salaComum: false })
  check(`${tag}: friendships`, (await befriend(ana, bruno)) && (await befriend(ana, carla)))
  const channel = moradaDeSala(srv.NOME)
  await ana.session.createSpaceChannel(channel, "apagar")
  await until(() => ana.session.founderOf(channel) === ana.address, 30_000)
  await ana.session.upsertRoom(channel, { room: "mural", name: "mural", kind: "text", layout: "feed", position: 100 })
  await ana.session.upsertRoom(channel, { room: "texto", name: "texto", kind: "text", position: 200 })
  for (const other of [bruno, carla]) await ana.session.seat(channel, other.address)
  check(`${tag}: everyone knows the feed room`, await until(() => [bruno, carla].every((c) => c.session.channels.includes(channel) && c.session.roomsOf(channel).some((r) => r.room === "mural" && r.layout === "feed"))))
  const brunosPost = await bruno.session.postNaSala(channel, "mural", "do Bruno")
  check(`${tag}: Carla and the old founder have the post`, await until(() => drawn(carla, channel, "mural").includes(brunosPost) && ana.session.history(channel).some((e) => e.payload?.id === brunosPost)))
  check(`${tag}: Carla, a plain member, may not delete it`, !carla.session.mayDeletePost(channel, "mural", brunosPost))
  await bruno.session.deletePostInRoom(channel, "mural", brunosPost)
  check(`${tag}: a third account on this core stops drawing it`, await until(() => !drawn(carla, channel, "mural").includes(brunosPost)))
  await bruno.session.send(channel, line(`depois de apagar ${tag}`, "texto"))
  check(`${tag}: the old founder is not deaf`, await until(() => hears(ana, channel, `depois de apagar ${tag}`)))
  notes.push(`${tag}: the ${version} founder still draws the deleted post: ${drawn(ana, channel, "mural").includes(brunosPost)}`)
  console.log(`  note ${notes.at(-1)}`)
  for (const s of open.splice(0)) s.disconnect()
  srv.fechar()
  srv = null
  await wait(500)
}

async function publicRound(version) {
  const tag = `${version} official community`
  console.log(`\n=== ${tag}: Ana founds on ${THIS_VERSION}, Bruno on ${version} ===`)
  srv = await levantarServidor({ ...PORTS, etiqueta: "apagar-publica", env: { ENCLAVE_SALA_PUBLICA: "on" } })
  const commons = `!orwell:${srv.NOME}`
  const ana = await account(cores.current, "Ana", srv)
  check(`${tag}: Ana joined the public room`, await until(() => ana.session.salaPublica?.juntos === true))
  const bruno = await account(cores[version], "Bruno", srv)
  check(`${tag}: the old app joined the public room`, await until(() => bruno.session.salaPublica?.juntos === true))
  await ana.session.upsertRoom(commons, { room: "mural", name: "mural", kind: "text", layout: "feed" })
  check(`${tag}: the old app knows the feed room`, await until(() => bruno.session.roomsOf(commons).some((r) => r.room === "mural")))
  const id = await ana.session.postNaSala(commons, "mural", "da Ana, para apagar")
  check(`${tag}: the old app has the post`, await until(() => bruno.session.history(commons).some((e) => e.payload?.id === id)))
  const feedRows = () => {
    const db = new DatabaseSync(srv.BASE ?? srv.base ?? join(srv.DADOS ?? "", "enclave.sqlite"), { readOnly: true })
    try {
      return db.prepare("SELECT COUNT(*) AS n FROM public_events WHERE feed = 1").get().n
    } finally {
      db.close()
    }
  }
  let before = -1
  try {
    before = feedRows()
  } catch (erro) {
    console.log(`  (database not read: ${String(erro)})`)
  }
  await ana.session.deletePostInRoom(commons, "mural", id)
  check(`${tag}: 6. this core stops drawing it`, await until(() => !drawn(ana, commons, "mural").includes(id)))
  if (before >= 0) check(`${tag}: 6. the server dropped the row`, await until(() => feedRows() === before - 1))
  check(`${tag}: the tombstone reached the old app`, await until(() => bruno.session.history(commons).some((e) => e.payload?.t === "redact" && e.payload?.target === id)))
  notes.push(`${tag}: the ${version} app keeps its copy of the deleted post on screen: ${drawn(bruno, commons, "mural").includes(id)}`)
  console.log(`  note ${notes.at(-1)}`)
  const eva = await account(cores[version], "Eva", srv)
  check(`${tag}: 6. a new old-core account joins`, await until(() => eva.session.salaPublica?.juntos === true && eva.session.roomsOf(commons).some((r) => r.room === "mural")))
  await wait(1500)
  check(`${tag}: 6. and never receives the deleted post`, !eva.session.history(commons).some((e) => e.payload?.id === id))
  // 7. A forged delete from the old app.
  const second = await ana.session.postNaSala(commons, "mural", "da Ana, fica")
  check(`${tag}: the old app has the second post`, await until(() => bruno.session.history(commons).some((e) => e.payload?.id === second)))
  const refusal = await bruno.session.deleteMessage(commons, second).then(() => "sent", (e) => String(e?.cause?.code ?? e?.message))
  check(`${tag}: 7. the server refuses the old app's forged delete`, refusal === "pub-sem-poder", refusal)
  check(`${tag}: 7. this core still draws the post`, drawn(ana, commons, "mural").includes(second))
  await ana.session.send(commons, line(`after the refusal ${tag}`))
  check(`${tag}: 7. the old app keeps working`, await until(() => hears(bruno, commons, `after the refusal ${tag}`)))
  for (const s of open.splice(0)) s.disconnect()
  srv.fechar()
  srv = null
  await wait(500)
}

try {
  for (const [version] of OLD) {
    await mlsRound(version)
    await oldFounderRound(version)
    await publicRound(version)
  }
} catch (erro) {
  check("no round threw", false, String(erro?.stack ?? erro))
}
for (const s of open.splice(0)) s.disconnect()
srv?.fechar()
console.log("\nWhat the old apps show:")
for (const note of notes) console.log(`  ${note}`)
process.exit(resumo() ? 0 : 1)
