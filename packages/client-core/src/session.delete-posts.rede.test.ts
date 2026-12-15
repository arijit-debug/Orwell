import { DatabaseSync } from "node:sqlite"
import { afterEach, describe, expect, it } from "vitest"
import { dobrarEnvolvimento, dobrarMural } from "./dobras.js"
import { dobrarSalaDeFeed, publicacoesDaSala, type EntradaDaSala, type PoderDaEquipa } from "./salaDeFeed.js"
import { ERROR_MAY_NOT_DELETE_POST } from "./sessao/deletePost.js"
import { CONFIG_DA_SALA_PUBLICA_POR_OMISSAO } from "../../../apps/server/src/sala-publica.js"
import {
  ate,
  canalComTodos,
  contasDeTeste,
  desligarContas,
  emparelharAparelho,
  levantarServidor,
  recarregar,
  type ContaDeTeste,
  type ServidorDeTeste,
} from "../../../apps/server/testes/cliente-de-teste.js"
import type { Session } from "./session.js"

/**
 * Deleting posts in feed rooms (1.4.14), with real sessions against a real
 * server: a community feed room (MLS) and a feed room of the official
 * community (the public room the server keeps).
 *
 * What a person SEES is the interface's fold (`dobrarSalaDeFeed` and
 * `publicacoesDaSala`) over the channel history this device holds, judged with
 * the room permissions this device knows: the same three calls `SalaDeFeed`
 * makes. Counted live, on a second account, on the author's second device,
 * and after a reload.
 */

let servidor: ServidorDeTeste | undefined
const open: Pick<ContaDeTeste, "session">[] = []

afterEach(async () => {
  desligarContas(open.splice(0) as ContaDeTeste[])
  await servidor?.fechar()
  servidor = undefined
})

const ROOM = "forum-mural"

/** The post ids of the room as the interface draws them on this session. */
function drawn(session: Session, channel: string, room = ROOM): string[] {
  const entries = session.history(channel) as unknown as EntradaDaSala[]
  const may = (who: string, power: PoderDaEquipa): boolean => session.permissoesEm(channel, who, { sala: room }).includes(power)
  const state = dobrarSalaDeFeed(entries, may)
  return publicacoesDaSala(entries, room, state, { veEscondidas: true }).map((p) => String(p.payload["id"]))
}

async function waitToSee(session: Session, channel: string, expected: string[], label: string): Promise<void> {
  await ate(() => JSON.stringify(drawn(session, channel).sort()) === JSON.stringify([...expected].sort()), label, 30_000)
}

describe("friends feed: the author deletes a post", () => {
  /** The feed as `feedOf` folds it (Social, and the profile's Posts tab): posts of the channel's owner, minus the author's tombstones. */
  const drawnFeed = (session: Session, channel: string, owner: string): string[] =>
    dobrarMural(session.history(channel).map((e) => ({ ...e, channel })), (c) => (c === channel ? owner : null)).map((p) => String(p.payload["id"]))

  it("gone for a friend and on the author's second device, live and after a reload; its comments are no longer drawn", async () => {
    servidor = await levantarServidor()
    const [ana, bruno] = (await contasDeTeste(servidor, ["Ana", "Bruno"])) as [ContaDeTeste, ContaDeTeste]
    open.push(ana, bruno)
    const feed = ana.session.feedChannel
    await ana.session.acceptFollower(bruno.address)
    await ate(() => bruno.session.channels.includes(feed), "Bruno follows Ana", 30_000)
    const phone = await emparelharAparelho(ana)
    open.push(phone)
    await ate(() => phone.session.feedChannel === feed, "Ana's phone knows her feed", 30_000)
    const stays = await ana.session.post("Fica")
    const goes = await ana.session.post("Vai-se")
    await ate(() => drawnFeed(bruno.session, feed, ana.address).length === 2 && drawnFeed(phone.session, feed, ana.address).length === 2, "both posts everywhere", 60_000)
    await bruno.session.commentOnPost(feed, goes, "Um comentário")
    await ate(() => ana.session.history(feed).some((e) => e.payload.t === "post.comment"), "the comment reached Ana", 30_000)

    await ana.session.deletePost(goes)
    await ate(() => JSON.stringify(drawnFeed(bruno.session, feed, ana.address)) === JSON.stringify([stays]), "gone for the friend, live", 30_000)
    await ate(() => JSON.stringify(drawnFeed(phone.session, feed, ana.address)) === JSON.stringify([stays]), "gone on the second device, live", 60_000)
    // The comment stays in the vault, but every view draws comments under a drawn post: with the post gone, so is its thread.
    expect(dobrarEnvolvimento(bruno.session.history(feed).map((e) => ({ ...e, channel: feed })), bruno.address).get(goes)?.comments).toHaveLength(1)
    const reloaded = await recarregar(bruno)
    expect(drawnFeed(reloaded.session, feed, ana.address)).toEqual([stays])
  }, 240_000)
})

describe("community feed room (MLS): deleting a post", () => {
  async function community(): Promise<{ ana: ContaDeTeste; bruno: ContaDeTeste; carla: ContaDeTeste; dora: ContaDeTeste; channel: string }> {
    servidor = await levantarServidor()
    const [ana, bruno, carla, dora] = (await contasDeTeste(servidor, ["Ana", "Bruno", "Carla", "Dora"], { salaComum: false })) as [
      ContaDeTeste,
      ContaDeTeste,
      ContaDeTeste,
      ContaDeTeste,
    ]
    open.push(ana, bruno, carla, dora)
    const channel = await canalComTodos(servidor, ana, [bruno, carla, dora])
    await ana.session.upsertRoom(channel, { room: ROOM, name: "Mural", kind: "text", layout: "feed" })
    await ana.session.defineRole(channel, { role: "mods", name: "Mods", powers: ["moderar"], rank: 5 })
    await ana.session.assignRoles(channel, carla.address, ["mods"])
    for (const account of [bruno, carla, dora]) {
      await ate(
        () => account.session.roomsOf(channel).some((sala) => sala.room === ROOM) && account.session.permissoesEm(channel, carla.address, { sala: ROOM }).includes("moderar"),
        `${account.nome} sees the feed room and Carla's role`,
        30_000,
      )
    }
    return { ana, bruno, carla, dora, channel }
  }

  it("the author deletes their own post: gone for another account and the author's second device, live and after a reload", async () => {
    const { ana, bruno, channel } = await community()
    const phone = await emparelharAparelho(bruno)
    open.push(phone)
    await ate(() => phone.session.channels.includes(channel), "Bruno's phone is in the community", 60_000)
    const stays = await ana.session.postNaSala(channel, ROOM, "Fica")
    const goes = await bruno.session.postNaSala(channel, ROOM, "Vai-se")
    await waitToSee(ana.session, channel, [stays, goes], "Ana sees both posts")
    await waitToSee(phone.session, channel, [stays, goes], "Bruno's phone sees both posts")

    expect(bruno.session.mayDeletePost(channel, ROOM, goes)).toBe(true)
    await bruno.session.deletePostInRoom(channel, ROOM, goes)
    await waitToSee(bruno.session, channel, [stays], "gone for the author")
    await waitToSee(ana.session, channel, [stays], "gone for another account, live")
    await waitToSee(phone.session, channel, [stays], "gone on the author's second device, live")

    const reloaded = await recarregar(ana)
    expect(drawn(reloaded.session, channel)).toEqual([stays])
  }, 240_000)

  it("a moderator deletes someone else's post; a member without the power cannot, and a forged tombstone changes nothing", async () => {
    const { ana, bruno, carla, dora, channel } = await community()
    const brunosPost = await bruno.session.postNaSala(channel, ROOM, "Do Bruno")
    const anasPost = await ana.session.postNaSala(channel, ROOM, "Da Ana")
    for (const account of [ana, bruno, carla, dora]) await waitToSee(account.session, channel, [brunosPost, anasPost], `${account.nome} sees both posts`)

    // Dora: no `moderar`. The gate says no, the core refuses, and a hand-made tombstone is ignored by every reader.
    expect(dora.session.mayDeletePost(channel, ROOM, brunosPost)).toBe(false)
    await expect(dora.session.deletePostInRoom(channel, ROOM, brunosPost)).rejects.toThrow(ERROR_MAY_NOT_DELETE_POST)
    await dora.session.send(channel, { t: "redact", id: crypto.randomUUID(), target: brunosPost, redactedAt: Date.now() })
    await ate(() => bruno.session.history(channel).some((e) => e.payload.t === "redact" && e.sender === dora.address), "the forged tombstone reached Bruno", 30_000)
    for (const account of [ana, bruno, carla, dora]) expect(drawn(account.session, channel).sort()).toEqual([brunosPost, anasPost].sort())

    // Carla moderates: she deletes Bruno's post. The founder deletes too (every check passes for her).
    expect(carla.session.mayDeletePost(channel, ROOM, brunosPost)).toBe(true)
    await carla.session.deletePostInRoom(channel, ROOM, brunosPost)
    for (const account of [ana, bruno, carla, dora]) await waitToSee(account.session, channel, [anasPost], `${account.nome}: Bruno's post is gone`)
    const brunosSecondPost = await bruno.session.postNaSala(channel, ROOM, "Outra do Bruno")
    await waitToSee(ana.session, channel, [anasPost, brunosSecondPost], "Ana sees Bruno's second post")
    expect(ana.session.mayDeletePost(channel, ROOM, brunosSecondPost)).toBe(true)
    await ana.session.deletePostInRoom(channel, ROOM, brunosSecondPost)
    for (const account of [bruno, dora]) await waitToSee(account.session, channel, [anasPost], `${account.nome}: the founder's delete holds`)
  }, 240_000)
})

describe("official community feed room (public): deleting a post", () => {
  async function publicRoom(): Promise<{ s: ServidorDeTeste; ana: ContaDeTeste; bruno: ContaDeTeste; carla: ContaDeTeste; dora: ContaDeTeste }> {
    const s = await levantarServidor({ salaPublica: CONFIG_DA_SALA_PUBLICA_POR_OMISSAO })
    servidor = s
    const [ana] = (await contasDeTeste(s, ["Ana"])) as [ContaDeTeste]
    open.push(ana)
    await ate(() => ana.session.salaPublica.juntos, "the founder joined")
    const others = (await contasDeTeste(s, ["Bruno", "Carla", "Dora"])) as [ContaDeTeste, ContaDeTeste, ContaDeTeste]
    open.push(...others)
    for (const account of others) await ate(() => account.session.salaPublica.juntos, `${account.nome} joined`)
    const [bruno, carla, dora] = others
    await ana.session.upsertRoom(s.sala, { room: ROOM, name: "Mural", kind: "text", layout: "feed" })
    await ana.session.defineRole(s.sala, { role: "mods", name: "Mods", powers: ["moderar"], rank: 5 })
    await ana.session.assignRoles(s.sala, carla.address, ["mods"])
    for (const account of others) {
      await ate(
        () => account.session.roomsOf(s.sala).some((sala) => sala.room === ROOM && sala.layout === "feed") && account.session.permissoesEm(s.sala, carla.address, { sala: ROOM }).includes("moderar"),
        `${account.nome} sees the feed room and Carla's role`,
        30_000,
      )
    }
    return { s, ana, bruno, carla, dora }
  }

  /** How many feed rows the server keeps for this room. */
  function feedRows(s: ServidorDeTeste): number {
    const db = new DatabaseSync(s.baseDeDados, { readOnly: true })
    try {
      return (db.prepare("SELECT COUNT(*) AS n FROM public_events WHERE canal = ? AND feed = 1").get(s.sala) as { n: number }).n
    } finally {
      db.close()
    }
  }

  it("the author deletes, a moderator deletes, the founder deletes: the server drops the post and its photo; a member without the power is refused by the server", async () => {
    const { s, ana, bruno, carla, dora } = await publicRoom()
    const photo = { url: "", inline: `data:image/jpeg;base64,${"Q".repeat(8_000)}`, key: "", nonce: "", digest: "", kind: "image" as const, name: "imagem-1", mediaType: "image/jpeg", byteLength: 8_000 }
    const withPhoto = await bruno.session.postNaSala(s.sala, ROOM, "Com foto", [], { media: [photo] })
    const brunosPost = await bruno.session.postNaSala(s.sala, ROOM, "Do Bruno")
    const dorasPost = await dora.session.postNaSala(s.sala, ROOM, "Da Dora")
    const all = [withPhoto, brunosPost, dorasPost]
    for (const account of [ana, bruno, carla, dora]) await waitToSee(account.session, s.sala, all, `${account.nome} sees the three posts`)
    expect(feedRows(s)).toBe(3)

    // Dora may not delete Bruno's post: the core refuses, and a hand-made tombstone is refused by the server.
    expect(dora.session.mayDeletePost(s.sala, ROOM, brunosPost)).toBe(false)
    await expect(dora.session.deletePostInRoom(s.sala, ROOM, brunosPost)).rejects.toThrow(ERROR_MAY_NOT_DELETE_POST)
    const refusal = await dora.session.send(s.sala, { t: "redact", id: crypto.randomUUID(), target: brunosPost, redactedAt: Date.now() }).catch((e: unknown) => e as Error)
    expect(refusal).toBeInstanceOf(Error)
    expect(JSON.stringify((refusal as Error).cause)).toContain("pub-sem-poder")
    expect(feedRows(s)).toBe(3)

    // The author deletes the post with the photo: off the server's disk, and off every screen.
    await bruno.session.deletePostInRoom(s.sala, ROOM, withPhoto)
    await ate(() => feedRows(s) === 2, "the server dropped the post row")
    for (const account of [ana, bruno, carla, dora]) await waitToSee(account.session, s.sala, [brunosPost, dorasPost], `${account.nome}: the photo post is gone`)

    // A moderator deletes Bruno's other post; the founder deletes Dora's.
    await carla.session.deletePostInRoom(s.sala, ROOM, brunosPost)
    await ana.session.deletePostInRoom(s.sala, ROOM, dorasPost)
    await ate(() => feedRows(s) === 0, "the server dropped both rows")
    for (const account of [ana, bruno, carla, dora]) await waitToSee(account.session, s.sala, [], `${account.nome}: the room is empty`)

    // A new member, who never saw the posts, pages the room: nothing comes back.
    const [eva] = (await contasDeTeste(s, ["Eva"])) as [ContaDeTeste]
    open.push(eva)
    await ate(() => eva.session.salaPublica.juntos && eva.session.roomsOf(s.sala).some((sala) => sala.room === ROOM), "Eva joined")
    await new Promise((resolve) => setTimeout(resolve, 500))
    expect(eva.session.history(s.sala).some((e) => e.payload.t === "post")).toBe(false)
  }, 240_000)
})
