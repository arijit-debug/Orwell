import { EXTENSAO_LIGACAO_DE_CONVITE, generateIdentity, parseServerName, type Payload } from "@enclave/protocol"
import { describe, expect, it } from "vitest"
import {
  addMembers,
  createChannel,
  decodeKeyPackage,
  encryptPayload,
  epochOf,
  generateKeyPackages,
  joinChannel,
  ownLeafIsStale,
  receive,
  renewOwnLeaf,
  rotateEpoch,
  type GroupSession,
} from "./group.js"
import { leafDeclares, leavesOf } from "./sender.js"

const HOME = parseServerName("enclave.test")
const CHANNEL = "!leaf-renewal:enclave.test"

/** The group as a client before 1.4.11 left it: `address`'s leaves do not declare the invite-link capability. */
function asOldClient(session: GroupSession, address: string): GroupSession {
  const tree = structuredClone(session.state.ratchetTree)
  for (const leaf of leavesOf(tree, address as never)) {
    const node = tree[leaf * 2]
    if (node?.nodeType === "leaf") node.leaf.capabilities.extensions = node.leaf.capabilities.extensions.filter((e) => e !== EXTENSAO_LIGACAO_DE_CONVITE)
  }
  return { ...session, state: { ...session.state, ratchetTree: tree } }
}

function text(body: string): Payload {
  return { t: "message", id: crypto.randomUUID(), sentAt: 1_700_000_000_000, body, attachments: [], mentions: [], links: [] }
}

function declares(session: GroupSession, address: string): boolean {
  const tree = session.state.ratchetTree
  return leavesOf(tree, address as never).every((leaf) => leafDeclares(tree, leaf, EXTENSAO_LIGACAO_DE_CONVITE))
}

describe("leaf renewal (Error 384 with an updated client)", () => {
  it("an epoch rotation keeps the old capabilities; a renewal writes what this client declares, and the other member follows", async () => {
    const founder = generateIdentity(HOME)
    const member = generateIdentity(HOME)
    let founderGroup = await createChannel(founder, CHANNEL)
    const [pack] = await generateKeyPackages(member, 1)
    const added = await addMembers(founderGroup, [decodeKeyPackage(pack!.wire)])
    let memberGroup = await joinChannel(CHANNEL, added.welcome, pack!.publicPackage, pack!.privatePackage)
    // Both devices hold the same tree, in which the founder's leaf was written by an old client.
    founderGroup = asOldClient(added.session, founder.address)
    memberGroup = asOldClient(memberGroup, founder.address)
    expect(ownLeafIsStale(founderGroup)).toBe(true)
    expect(ownLeafIsStale(memberGroup)).toBe(false)

    // The fact behind the bug: a commit copies the capabilities of the leaf it replaces.
    const rotated = await rotateEpoch(founderGroup)
    expect(declares(rotated.session, founder.address)).toBe(false)

    const renewed = await renewOwnLeaf(founderGroup)
    expect(renewed.commits).toHaveLength(1)
    expect(epochOf(renewed.session)).toBe(epochOf(founderGroup) + 1n)
    expect(declares(renewed.session, founder.address)).toBe(true)
    expect(ownLeafIsStale(renewed.session)).toBe(false)
    // The state given is not changed: a commit the server refuses leaves the group as it was.
    expect(declares(founderGroup, founder.address)).toBe(false)

    const seen = await receive(memberGroup, renewed.commits[0]!)
    expect(seen.kind).toBe("epoch")
    if (seen.kind !== "epoch") return
    expect(declares(seen.session, founder.address)).toBe(true)
    const sent = await encryptPayload(renewed.session, text("after the renewal"))
    const read = await receive(seen.session, sent.ciphertext)
    expect(read.kind).toBe("payload")
    if (read.kind === "payload") expect(read.payload).toMatchObject({ t: "message", body: "after the renewal" })
  })
})
