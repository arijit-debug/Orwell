import type { DesafioDeTrabalho, ProvaDeTrabalho } from "@enclave/protocol"
import type { ProfileSendReason } from "../vault.js"

/*
  The session's public names that need no session: the outcomes, limits,
  capability words and error keys its callers read, and the shapes it returns.
  Moved out of `session.ts` unchanged (1.4.15); `session.ts` re-exports the
  public ones, so every import path stays the same.
*/

/** What one connection sent in whole profiles, by reason: frames and ciphertext bytes. See `profileSendStats`. */
export interface ProfileSendStats {
  /** When this connection started (`Date.now()`); the counters cover from here. */
  since: number
  byReason: Record<ProfileSendReason, { count: number; bytes: number }>
}

export function noProfileSends(): ProfileSendStats["byReason"] {
  return {
    joined: { count: 0, bytes: 0 },
    changed: { count: 0, bytes: 0 },
    newcomer: { count: 0, bytes: 0 },
    request: { count: 0, bytes: 0 },
    repair: { count: 0, bytes: 0 },
  }
}

/** See `Session.diagnostico`. */
export interface DiagnosticoDaSessao {
  gravacoesDoCofre: number
  temporizadoresAtrasados: number
  maiorAtrasoMs: number
}

/** Finds a nonce for a proof-of-work challenge. The hosts give one that runs in a worker. See `prova-worker.ts`. */
export type ResolverDaProva = (desafio: DesafioDeTrabalho, aoProgresso?: (fraccao: number) => void) => Promise<ProvaDeTrabalho>

/**
 * What seating somebody actually did — the difference between a repair that
 * moved and one that had nothing to move.
 *
 * The interface needs this to tell the truth after a button press: "invited"
 * and "reseated" both mean a welcome is now waiting for them to open the app,
 * "live" means the cryptography already proves they are reading, and
 * "unproven" means this device has not heard enough from the channel to judge
 * and deliberately did nothing rather than risk re-seating a healthy member.
 */
export type SeatOutcome = "invited" | "reseated" | "live" | "unproven"

/**
 * A seat outcome, or the rate limiter declining an unattended retry, or a
 * device of an account already seated that has no key packages to be seated
 * with ("device-unreachable": nothing was spent, the brake IS recorded, and
 * the next pass past the cooldown tries again). Ver `repairInvite`.
 */
export type RepairOutcome = SeatOutcome | "cooldown" | "device-unreachable"

/**
 * How long each member waits its turn before answering a rejoin request.
 *
 * Answers are staggered by position in the member list so the channel's
 * members do not all commit a new seat for the same person at the same
 * instant. Concurrent commits are the fork: MLS applies one of them and the
 * rest are garbage, which splits the channel into groups that share an id and
 * nothing else — two people in "the same room", each alone in a call.
 */
export const REJOIN_TURN_MS = 3_000

/**
 * The rate limit per pair for repairs that the live connection triggers (F9,
 * 20/10/2026): someone's presence flickering, a friend request from someone
 * already a friend. Ten minutes is enough for flickering presence not to become
 * a flickering repair, and is short next to the six-hour limit on key packages,
 * which stays underneath (`repairInvite`).
 */
export const REPARAR_PAR_MS = 10 * 60_000

/**
 * What a device says in a channel's device signal so others know it deduplicates
 * its own retransmission (S1, §4.6 of the plan). A 0.5.7 client never says it:
 * it stored each comment or ticket retransmitted as a new entry, so that
 * retransmission only runs where all leaves said it. In the `capacidades` field
 * of `typing`, which a 0.5.7 throws away without rejecting the payload; no new
 * field on the wire.
 */
export const CAPACIDADE_REENVIO = "reenvio-v1"

/**
 * A profile request (F10, F14): whoever reads it in a channel's device signal
 * publishes their profile in that channel. Goes out when someone in the channel
 * appears without a name.
 */
export const CAPACIDADE_PEDE_PERFIS = "pede-perfis"

/**
 * The 1.2 permissions model (`permissoes.ts` in the protocol): this device reads
 * the `rank`, the `perms`, and new powers. In the device signal, like
 * retransmission. It is the gate to delegation (decision D13): a non-admin with
 * `gerircargos` only manages roles in a channel where all leaves said so,
 * because a 1.0.x or a 1.1.0 does not accept what they assign.
 */
export const CAPACIDADE_PERMISSOES = "permissoes-v1"

/**
 * In the device signal (1.3.44, P-10): this device reads the channel state from the
 * server cofre, and knows `canal.chave`. The key is sent only in a channel where
 * every leaf said so, or declares `EXTENSAO_COFRE_DO_CANAL` in its leaf.
 */
export const CAPACIDADE_COFRE_DO_CANAL = "cofre-do-canal-v1"

/**
 * What a step of own retransmission returns (S1).
 *
 * `falhas`: how many sends launched (no connection, vault full). The caller only
 * marks the channel done with zero (finding 2 from the 0.7.0 revision). `retido`:
 * stayed unsent because not all leaves announced themselves (§4.6).
 */
export interface Reenvio {
  falhas: number
  retido: boolean
}

export const semReenvio = (): Reenvio => ({ falhas: 0, retido: false })

/** A slot to request, with request spacing. See `lugaresPorPedir` in the vault. */
export type LugarPorPedir = { desde: number; tentativas: number; proxima: number }

/**
 * The largest sealed payload this client will hand to a server.
 *
 * The gateway measures the whole frame and refuses an oversized one *fatally*,
 * closing the connection. Discovering that after the message is persisted and
 * on screen is the worst possible order: the person sees a sent message that
 * no one will ever receive. Checked before anything is written, so an image
 * that will not fit fails as a plain, honest error at the composer instead.
 * Kept below the gateway's own ceiling, leaving room for the JSON around it.
 */
export const MAX_SEALED_BYTES = 11 * 1024 * 1024

/**
 * A channel as `roomsOf` returns it.
 *
 * `afk` only appears in the channel's AFK room (at most one). See `SalaAfk`.
 */
export interface SalaListada {
  room: string
  name: string
  category: string
  kind: "text" | "voice"
  layout?: string
  position: number
  afk?: { minutos: number }
  /**
   * The timestamp the vault saved it with (3/11/2026). The interface adds what
   * arrives in memory, and only a message newer than this can cover it: without
   * this, an old republish would beat the vault. See `useRooms`.
   */
  updatedAt?: number
}

/**
 * What a "Fetch" ended in. On "ninguem" from the members' request, the author's
 * state comes along (`autorLigado`, `autor`; see `DesfechoDoAnexo`): the screen
 * says which of the two it was, and asks again when the author connects.
 */
export type DesfechoDoTrazer =
  | { ok: true }
  | { ok: false; motivo: "ninguem"; autorLigado?: boolean; autor?: string }
  | { ok: false; motivo: "sem-irmao" | "sem-ligacao" }

/** What `trazerMedia` can fetch: an attachment of a message or post, an account's portrait, or a `sha`. */
export type MediaATrazer = { channel: string; alvo: string; indice: number } | { a: string } | { sha: string }
