import {
  CAPACIDADE_COFRE_CIFRADO,
  CAPACIDADE_SINAL_EFEMERO,
  CAPACIDADE_ENVIO_RECUSADO,
  CAPACIDADE_HISTORICO_RECUSADO,
  CAPACIDADE_FIM_DO_RESYNC,
  CAPACIDADE_ECO_MAGRO,
  CAPACIDADE_ENVIO_ATRASADO,
  CAPACIDADE_PROVA_DE_TRABALHO,
  CAPACIDADE_LIMITES_DE_CONTA_NOVA,
  CAPACIDADE_LIMITE_DE_CANAIS,
  CAPABILITY_ROOM_LIMIT,
  CAPACIDADE_MANIFESTO_AO_VIVO,
  CAPABILITY_CARD_MISSING,
  CAPACIDADE_SALA_PUBLICA,
  CAPACIDADE_MEMBROS_DA_SALA_PUBLICA,
  CAPACIDADE_NOMES_DA_SALA_PUBLICA,
  CAPACIDADE_FEED_DA_SALA_PUBLICA,
} from "@enclave/protocol"

/*
  What this client announces in its `hello` (moved out of `session.ts` unchanged, 1.4.15).
*/

/**
 * What this client guarantees to the server, said in the `hello`.
 *
 * `commit-after-echo`: a commit of ours is applied only after the echo. It is true on all paths that commit, because all go through `#publicarCommit`, invite, admission, expulsion, remove and restore seat, entry by card. A new path that sends a handshake by another gate makes this false, and the server would lock the room with our word: the second round test in `session.particao-rele.test.ts` runs them all against a server that demands it.
 */
/*
  `sinal-efemero` (S4): this client reads and sends `channel.sinal`, the ephemeral frame of hashes and requests of sync between accounts. The server only delivers it to whoever announces it; an old server ignores the name.
  */
/*
  `envio-recusado` (S6): this client reads the rejection of a send for rate limit (`channel.rejected` with `rate-limited`) and retries the send. See `#aoRecusaPorRitmo`.
  */
/** What `#sondarHello` answers when the server refuses this app's version. */
export const VERSAO_ANTIGA_NA_SONDAGEM = "versao-antiga" as const

export const GARANTIAS_DO_CLIENTE = [
  "commit-after-echo",
  // 1.3.44 (P-10): this client reads and writes the channel state in the server cofre.
  CAPACIDADE_COFRE_CIFRADO,
  CAPACIDADE_SINAL_EFEMERO,
  CAPACIDADE_ENVIO_RECUSADO,
  CAPACIDADE_HISTORICO_RECUSADO,
  // 1.3.38: this client waits for the end of a `welcome.resync` before resetting its key ring.
  CAPACIDADE_FIM_DO_RESYNC,
  // A-101: this client takes its own sends back without the ciphertext, and finds a late ledger act by its `ref`.
  CAPACIDADE_ECO_MAGRO,
  // A-044: this client reads a message refused for a stale epoch, catches the channel up and sends it again.
  CAPACIDADE_ENVIO_ATRASADO,
  // 1.3.26: this client solves the proof of work, and understands the new-account refusals.
  CAPACIDADE_PROVA_DE_TRABALHO,
  CAPACIDADE_LIMITES_DE_CONTA_NOVA,
  // 1.3.26: this client says which new channel is a community, and reads a refused invite.
  CAPACIDADE_LIMITE_DE_CANAIS,
  // 1.3.26: this client tells the server when it creates and deletes a room.
  CAPABILITY_ROOM_LIMIT,
  // 1.3.26: this client reads its account's new manifest, sent unasked (the new-device notice).
  CAPACIDADE_MANIFESTO_AO_VIVO,
  // Hotfix of 22/11/2026: this client posts the common room card again when told it is missing.
  CAPABILITY_CARD_MISSING,
  // 1.4.0: this client joins the public common room. See `salaPublica.ts`.
  CAPACIDADE_SALA_PUBLICA,
  // 1.4.1: this client hears members come and go in the public room (`pub.member`).
  CAPACIDADE_MEMBROS_DA_SALA_PUBLICA,
  // 1.4.5: this client asks for and answers names in the public room, sealed (`nomesPublicos.ts`).
  CAPACIDADE_NOMES_DA_SALA_PUBLICA,
  CAPACIDADE_FEED_DA_SALA_PUBLICA,
]
