import { IDADE_PARA_VOTAR_MS } from "@enclave/protocol"
import { strings } from "../strings.js"
import { ehCanalOficial } from "./oficial.js"

const HORA_MS = 60 * 60 * 1000
const DIA_MS = 24 * HORA_MS

/**
 * Does the 5-day rule for votes (17/11/2026, `idade-da-conta.ts`) apply in this channel?
 *
 * Only in the official public community (1.4.13). It is an anti-abuse rule for an
 * open place, where anyone on the server walks in; in a private community the members are
 * people the founder invited, and there it only made a founder's first poll end with zero
 * votes. The rule is the reader's (each app counts the votes it sees), so this is where it
 * is decided. Apps of 1.4.12 and older still apply it everywhere: they count fewer votes from
 * accounts younger than 5 days in private communities, and nothing else differs.
 */
export function regraDaIdadeNoCanal(canal: string | null | undefined, commonRoom: string | null | undefined): boolean {
  return ehCanalOficial(canal, commonRoom)
}

/**
 * The line the New poll sheet shows about who can vote (1.4.13), or `null`.
 *
 * Outside the official community: nothing, no limit applies. In it: accounts younger than
 * 5 days cannot vote; and when THIS account is one of them and the poll closes before it
 * turns 5 days, the line says so, with the time left.
 */
export function avisoDaNovaVotacao({
  oficial,
  criadaEm,
  fechoEm,
  agora,
}: {
  oficial: boolean
  criadaEm: number | null
  fechoEm: number | null
  agora: number
}): string | null {
  if (!oficial) return null
  if (criadaEm !== null) {
    const podeVotarEm = criadaEm + IDADE_PARA_VOTAR_MS
    if (podeVotarEm > agora && (fechoEm === null ? false : fechoEm < podeVotarEm)) {
      const falta = podeVotarEm - agora
      const quando =
        falta < DIA_MS ? strings.contaNova.limites.horas(Math.max(1, Math.ceil(falta / HORA_MS))) : strings.contaNova.limites.dias(Math.ceil(falta / DIA_MS))
      return strings.votacao.avisoNaoPodesVotar(quando)
    }
  }
  return strings.votacao.avisoContasNovas
}
