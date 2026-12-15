/*
  Deleting a post in a community feed room (1.4.14), MLS or the official
  community's public room.

  No new payload. The tombstone is the `redact` every client already parses,
  on the post id, in the channel the post lives in: an older client stores it
  and keeps working. Who may send it: the post's author, or whoever has
  `moderar` in the post's room (the founder always does). Every receiver
  judges the same rule again (`dobrarSalaDeFeed`), and in the public room the
  server judges it before it stores anything, then deletes the post from disk
  (`apps/server/src/sala-publica.ts`).

  The personal feed keeps its own path (`Session.deletePost`): there the author
  is the only one who may delete, and there is no room.
*/
import type { Payload } from "@enclave/protocol"

/** The key `deletePostInRoom` throws. Stable: the interface maps it to an error code. */
export const ERROR_MAY_NOT_DELETE_POST = "you may not delete this post"

/** The part of a stored entry this module reads. */
export interface DeletableEntry {
  sender: string
  payload: { t: string } & Readonly<Record<string, unknown>>
}

/** The author of post `target` in these entries; absent when this device does not hold it. */
export function postAuthor(entries: Iterable<DeletableEntry>, target: string): string | undefined {
  for (const entry of entries) if (entry.payload.t === "post" && entry.payload["id"] === target) return entry.sender
  return undefined
}

/**
 * May `me` delete the post whose author is `author`? The author always; anyone
 * else only with `moderar` in the room. An unknown author (no target, or a post
 * this device does not hold) asks the moderation question alone.
 */
export function mayDeletePostHere(me: string, author: string | undefined, moderates: () => boolean): boolean {
  if (author !== undefined && author === me) return true
  return moderates()
}

/** Refuse, before anything leaves, a delete this account may not make. */
export function requireMayDeletePost(may: boolean, channel: string): void {
  if (!may) throw new Error(ERROR_MAY_NOT_DELETE_POST, { cause: { channel } })
}

/** The tombstone of a post. */
export function postTombstone(target: string, now = Date.now()): Payload {
  return { t: "redact", id: crypto.randomUUID(), target, redactedAt: now }
}
