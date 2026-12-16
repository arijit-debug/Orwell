import { parseServerName } from "@enclave/protocol"

/**
 * The server the window asks a registration challenge for (1.4.16 F10b).
 *
 * The create screen asks it before the account exists, for the server in its
 * field. `undefined` keeps the old call: the account's own server. A string
 * must parse as a server name; anything else is refused, and no socket opens.
 */
export function servidorDoDesafio(servidor: unknown): { ok: true; servidor: string | undefined } | { ok: false } {
  if (servidor === undefined) return { ok: true, servidor: undefined }
  if (typeof servidor !== "string" || servidor.length === 0 || servidor.length > 253) return { ok: false }
  try {
    return { ok: true, servidor: parseServerName(servidor) }
  } catch {
    return { ok: false }
  }
}
