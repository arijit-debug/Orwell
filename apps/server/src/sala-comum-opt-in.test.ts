import { EventEmitter } from "node:events"
import { mkdtempSync, rmSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { Session, Vault, type VaultBackend } from "@enclave/client-core"
import { parseServerName } from "@enclave/protocol"
import { expect, it, vi } from "vitest"
import type { WebSocket as ServerSocket } from "ws"
import { buildServer } from "./app.js"
import { loadConfig } from "./config.js"

it.each([true, false])("subscribes a new account that opts in before connecting (card available: %s)", async (cardAvailable) => {
  const dataDir = mkdtempSync(join(tmpdir(), "enclave-common-opt-in-"))
  const serverName = parseServerName("localhost:8469")
  const commonRoom = `!orwell:${serverName}`
  const server = await buildServer(loadConfig({
    ENCLAVE_SERVER_NAME: serverName,
    ENCLAVE_COMMON_ROOM: commonRoom,
    ENCLAVE_COMMUNITY_MODE: "true",
    ENCLAVE_DATA_DIR: dataDir,
    ENCLAVE_DB_PATH: ":memory:",
    ENCLAVE_SFU_PORT: "0",
  }))
  const sessions: Session[] = []

  class LocalSocket extends EventTarget {
    readyState = 0
    readonly peer = Object.assign(new EventEmitter(), {
      OPEN: 1, readyState: 1, bufferedAmount: 0,
      send: (data: string) => queueMicrotask(() => this.dispatchEvent(new MessageEvent("message", { data }))),
      close: () => this.close(),
    })

    constructor() {
      super()
      server.gateway.accept(this.peer as unknown as ServerSocket, "127.0.0.1")
      queueMicrotask(() => {
        this.readyState = 1
        this.dispatchEvent(new Event("open"))
      })
    }

    send(data: string): void {
      queueMicrotask(() => this.peer.emit("message", Buffer.from(data)))
    }

    close(): void {
      if (this.readyState === 3) return
      this.readyState = this.peer.readyState = 3
      this.peer.emit("close")
      this.dispatchEvent(new Event("close"))
    }
  }

  async function signUp(name: string, optIn: boolean) {
    let bytes: Uint8Array | null = null
    const backend: VaultBackend = {
      supportsOsProtection: false,
      read: async () => bytes,
      write: async (value) => { bytes = value },
      clear: async () => { bytes = null },
    }
    const vault = new Vault(backend)
    await vault.create("test passphrase")
    const session = new Session(vault)
    sessions.push(session)
    const { address } = await session.createIdentity(serverName)
    await session.escolherSalaComum(optIn)
    await session.prepararContaNova()
    await session.connect()
    await session.updateProfile({ displayName: name, donations: [] })
    return { session, address }
  }

  vi.stubGlobal("WebSocket", LocalSocket)
  try {
    const founder = await signUp("Founder", true)
    await vi.waitFor(() => expect(server.store.hasGroupInfo(commonRoom)).toBe(true), { timeout: 5000 })
    expect(server.store.claimantOf(commonRoom)).toBe(founder.address)
    const oldMember = await signUp("Old member", true)
    await vi.waitFor(() => {
      expect(founder.session.membersOf(commonRoom)).toContain(oldMember.address)
      expect(server.store.hasGroupInfo(commonRoom)).toBe(true)
    }, { timeout: 5000 })
    const outside = await signUp("Outside", false)
    if (!cardAvailable) {
      expect(server.store.takeGroupInfo(commonRoom)).toBeDefined()
      /*
        And it stays taken while the newcomer arrives. The members put the card back by design
        (a deferred republish after their last commit, `agendarCartao`, and `cardMissing`): one
        such put landing after the take let the newcomer in by external commit, with no Welcome,
        about 2 runs in 12 (seen in the server's `channel.groupinfo` handler, gateway.ts, after
        the take). This case is about the path with no card, so the server keeps none.
      */
      const guardar = server.store.putGroupInfo.bind(server.store)
      server.store.putGroupInfo = ((canal: string, info: Uint8Array) =>
        canal === commonRoom ? { ok: true as const } : guardar(canal, info)) as typeof server.store.putGroupInfo
    }
    const newcomer = await signUp("Newcomer", true)
    await vi.waitFor(() => {
      expect(server.store.isSubscribed(commonRoom, newcomer.address)).toBe(true)
      expect(founder.session.membersOf(commonRoom)).toContain(newcomer.address)
      expect(newcomer.session.channels).toContain(commonRoom)
    }, { timeout: 5000 })
    expect(server.store.hasWelcomeFor(commonRoom, newcomer.address)).toBe(!cardAvailable)
    expect(server.store.claimantOf(commonRoom)).toBe(founder.address)
    expect(server.store.isSubscribed(commonRoom, outside.address)).toBe(false)
    expect(outside.session.channels).not.toContain(commonRoom)
  } finally {
    for (const session of sessions) session.disconnect()
    vi.unstubAllGlobals()
    await server.close()
    rmSync(dataDir, { recursive: true, force: true })
  }
}, 20000)
