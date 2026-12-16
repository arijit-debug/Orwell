import { strings } from "../strings.js"
import { ehCanalOficial } from "./oficial.js"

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
 * 5 days cannot vote. The same line for every account: since 1.4.16 (F21) the sheet of a new
 * account is the same as an old account's, and a new account learns it cannot vote yet only
 * when it taps an option (`semVoto`, context 6).
 */
export function avisoDaNovaVotacao({ oficial }: { oficial: boolean }): string | null {
  return oficial ? strings.votacao.avisoContasNovas : null
}
