import { describe, expect, it } from "vitest"
import type { VaultContents } from "../vault.js"
import { notePoolIsCurrent, poolIsFromAnOlderClient } from "./leafRenewal.js"

describe("the key packages an older version published (Error 384)", () => {
  it("a vault with no note has an old pool; after the note it is current; a note of other capabilities is old again", () => {
    const contents = {} as VaultContents
    expect(poolIsFromAnOlderClient(contents)).toBe(true)
    notePoolIsCurrent(contents)
    expect(poolIsFromAnOlderClient(contents)).toBe(false)
    // What a later version, with one more capability, reads in a vault this version noted.
    ;(contents as unknown as { capacidadesDaReserva: string }).capacidadesDaReserva += ",1"
    expect(poolIsFromAnOlderClient(contents)).toBe(true)
  })
})
