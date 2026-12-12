import { encodeDeviceCredential, generateIdentity, parseServerName } from "@enclave/protocol"
import { createGroup, defaultLifetime, encodeMlsMessage, generateKeyPackageWithKey } from "ts-mls"
import { describe, expect, it } from "vitest"
import {
  addMembers,
  createChannel,
  decodeKeyPackage,
  exportKeyPackage,
  generateKeyPackages,
  importKeyPackage,
  joinChannel,
  receive,
  removeMembers,
  rotateEpoch,
  type GroupSession,
} from "./group.js"
import { enclaveCapabilities, enclaveClientConfig, loadSuite } from "./suite.js"

const X_WING = "MLS_256_XWING_CHACHA20POLY1305_SHA512_Ed25519"
const OLD_SUITE = "MLS_128_DHKEMX25519_CHACHA20POLY1305_SHA256_Ed25519"
const HOME = parseServerName("enclave.test")
const CHANNEL = "!suites:enclave.test"

async function packageWithCapabilities(ciphersuites: ReturnType<typeof enclaveCapabilities>["ciphersuites"]) {
  const identity = generateIdentity(HOME)
  return generateKeyPackageWithKey(
    { credentialType: "basic", identity: encodeDeviceCredential(identity.credential) },
    { ...enclaveCapabilities(), ciphersuites },
    defaultLifetime,
    [],
    { signKey: identity.deviceSigningPrivateKey, publicKey: identity.deviceSigningPublicKey },
    await loadSuite(),
  )
}

async function applyCommit(session: GroupSession, commit: Uint8Array) {
  const received = await receive(session, commit)
  expect(received.kind).toBe("epoch")
  if (received.kind !== "epoch") throw new Error("expected an MLS epoch")
  return received.session
}

describe("MLS ciphersuite", () => {
  it("uses and advertises only X-Wing in new groups and published key packages", async () => {
    const identity = generateIdentity(HOME)
    const [generated] = await generateKeyPackages(identity, 1)
    const keyPackage = decodeKeyPackage(generated!.wire)
    expect(keyPackage.cipherSuite).toBe(X_WING)
    expect(keyPackage.leafNode.capabilities.ciphersuites).toEqual([X_WING])

    const group = await createChannel(identity, CHANNEL)
    expect(group.state.groupContext.cipherSuite).toBe(X_WING)
    const founder = group.state.ratchetTree[0]
    expect(founder?.nodeType === "leaf" && founder.leaf.capabilities.ciphersuites).toEqual([X_WING])
  })

  it("has no alternate suite selection", async () => {
    const suite = await loadSuite()
    expect(await Reflect.apply(loadSuite, undefined, [OLD_SUITE])).toBe(suite)
  })

  it("refuses a signed X-Wing key package whose leaf advertises only the old suite", async () => {
    const group = await createChannel(generateIdentity(HOME), CHANNEL)
    const { publicPackage } = await packageWithCapabilities([OLD_SUITE])
    await expect(addMembers(group, [publicPackage])).rejects.toThrow("MLS key package must use and advertise X-Wing")
  })

  it.each([false, true])("adds, updates and removes in a mixed group (old founder: %s)", async (oldFounder) => {
    const old = await packageWithCapabilities([X_WING, OLD_SUITE])
    const [modern] = await generateKeyPackages(generateIdentity(HOME), 1)
    const suite = await loadSuite()
    const founder = oldFounder
      ? {
          channel: CHANNEL,
          suite,
          state: await createGroup(
            new TextEncoder().encode(CHANNEL), old.publicPackage, old.privatePackage, [], suite, enclaveClientConfig(),
          ),
        }
      : await createChannel(generateIdentity(HOME), CHANNEL)
    const joining = oldFounder
      ? modern!
      : importKeyPackage(exportKeyPackage({ ...old, wire: encodeMlsMessage({ version: "mls10", wireformat: "mls_key_package", keyPackage: old.publicPackage }) }))

    const added = await addMembers(founder, [joining.publicPackage])
    let first = added.session
    let second = await joinChannel(CHANNEL, added.welcome, joining.publicPackage, joining.privatePackage)

    for (let round = 0; round < 2; round++) {
      const updated = await rotateEpoch(first)
      second = await applyCommit(second, updated.commits[0]!)
      first = updated.session

      const [extra] = await generateKeyPackages(generateIdentity(HOME), 1)
      const invited = await addMembers(first, [extra!.publicPackage])
      second = await applyCommit(second, invited.commit)
      const removed = await removeMembers(invited.session, [2])
      for (const commit of removed.commits) second = await applyCommit(second, commit)
      first = removed.session
      expect(second.state.groupContext).toEqual(first.state.groupContext)
      const previousFirst = first
      first = second
      second = previousFirst
    }
  })
})
