import { IDADE_PARA_VOTAR_MS } from "@enclave/protocol"
import type { ContaNovaNaPonte } from "../hooks/useContaNova.js"
import { strings } from "../strings.js"

const HORA_MS = 60 * 60 * 1000
const DIA_MS = 24 * HORA_MS

/** The time left, as the catalog says it: hours under a day, days from there; always rounded up, never zero. */
function falta(ms: number): string {
  return ms < DIA_MS ? strings.contaNova.limites.horas(Math.max(1, Math.ceil(ms / HORA_MS))) : strings.contaNova.limites.dias(Math.ceil(ms / DIA_MS))
}

/**
 * The limits of a new account that still hold at `agora`, one sentence each, with when
 * each ends (1.4.13). The notice "Some features open in 24 h" named none.
 *
 * What the server enforces comes in `auth.ok` (`ContaNovaNaPonte`): the two phases and the
 * message intervals of the official community. What the app enforces on its own follows
 * the same phases (`#recusarPelaContaNova` in the core: images in the first day, a friend
 * request before a direct message for 72 hours; links as plain text for the first day). The
 * vote in the official community opens at 5 days (`IDADE_PARA_VOTAR_MS`), counted from the
 * creation the server gives (`ate24h` minus a day). The people and community counts are
 * the server's settings and do not come to the app, so those lines say "a few".
 */
export function limitesDaContaNova(conta: ContaNovaNaPonte, agora: number): string[] {
  const t = strings.contaNova.limites
  const linhas: string[] = []
  const ate24h = conta.ate24h - agora
  const ate72h = conta.ate72h - agora
  if (ate24h > 0) {
    linhas.push(t.anexos(falta(ate24h)), t.ligacoes(falta(ate24h)))
    linhas.push(t.ritmoDoPrimeiroDia(conta.intervaloAte24hS, falta(ate24h), conta.intervaloAte72hS, falta(conta.ate72h - conta.ate24h)))
  } else if (ate72h > 0) {
    linhas.push(t.ritmo(conta.intervaloAte72hS, falta(ate72h)))
  }
  if (ate72h > 0) linhas.push(t.directas(falta(ate72h)), t.pessoas(falta(ate72h)), t.comunidades(falta(ate72h)))
  const votar = conta.ate24h - DIA_MS + IDADE_PARA_VOTAR_MS - agora
  if (votar > 0) linhas.push(t.votos(falta(votar)))
  return linhas
}
