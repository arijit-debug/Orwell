import { chaveDaComunidade, lerOrdem, ordenarComunidades } from "./ordemDasComunidades.js"

/**
 * Which community is selected when the app opens (1.4.14).
 *
 * The rule: the FIRST community in the person's rail order, the order the rail draws
 * (`ordenarComunidades`): their stored order when there is one, else the official community
 * first for its members, else the core's order.
 *
 * The official community is the server's public room. It reaches the channel list only after
 * `hello.ok`, later than the communities the vault restores, so the first list the app sees
 * usually lacks it. Picking from that list selected another community, and the rail then put
 * the official one above it. So when the official community is (or may be) first and is not
 * in the list yet, the start-up selection WAITS for it, at most `ESPERA_PELA_OFICIAL_MS`
 * after entering (the owner's "3 s more on the loading screen"), and only then falls back to
 * the first community that is there. It never selects another one first to jump later.
 *
 * Pure: the app gives it what it knows, and acts on the answer.
 */
export const ESPERA_PELA_OFICIAL_MS = 3_000

/** Mutable only for tests, as `postLoginHold`: the ceiling the app reads at each entry. */
export const esperaPelaOficial = { ms: ESPERA_PELA_OFICIAL_MS }

export type EscolhaDeArranque = { tipo: "escolher"; canal: string | null } | { tipo: "esperar" }

export interface DadosDoArranque {
  /** The communities the rail can draw now (no feeds, direct conversations or private rooms), in the core's order. */
  comunidades: readonly string[]
  /** The stored rail order (`comunidades.ordem`), if any. */
  ordem: string | undefined
  /** The official community the server announced, when known. */
  oficial: string | null
  /** The server answered which community is official (`hello.ok`), even if the answer is none. */
  oficialConhecida: boolean
  /** This account joins the official community (the `sala-comum` preference is "entrar"). */
  membroDaOficial: boolean
  /** The ceiling passed for this entry. */
  esperaAcabou: boolean
  /** The account's preferences (the order, the membership) are read. Until then nothing is known. Absent: read. */
  preferenciasLidas?: boolean
}

export function escolhaDeArranque(d: DadosDoArranque): EscolhaDeArranque {
  const carril = ordenarComunidades(d.comunidades, d.ordem, d.oficial)
  const primeira = carril[0] ?? null
  if (d.esperaAcabou) return { tipo: "escolher", canal: primeira }
  // The order and the membership are the account's: the first list can come before they are read.
  if (d.preferenciasLidas === false) return { tipo: "esperar" }
  if (!d.membroDaOficial) return { tipo: "escolher", canal: primeira }
  // Ready: in the list, and known to be the official one. The rail order already puts it where it belongs.
  if (d.oficial !== null && d.comunidades.includes(d.oficial)) return { tipo: "escolher", canal: primeira }
  // The server said this one has no official community: nothing to wait for.
  if (d.oficialConhecida && d.oficial === null) return { tipo: "escolher", canal: primeira }
  return oficialPodeSerAPrimeira(d) ? { tipo: "esperar" } : { tipo: "escolher", canal: primeira }
}

/** Would the official community, once it is in the list, come before every community that is there? */
function oficialPodeSerAPrimeira(d: DadosDoArranque): boolean {
  const chaves = lerOrdem(d.ordem)
  // No stored order: the official community is first for its members.
  if (chaves.length === 0) return true
  const presentes = new Set(d.comunidades.map(chaveDaComunidade))
  const primeiraPresente = chaves.findIndex((chave) => presentes.has(chave))
  if (d.oficial !== null) {
    const lugar = chaves.indexOf(chaveDaComunidade(d.oficial))
    return lugar !== -1 && (primeiraPresente === -1 || lugar < primeiraPresente)
  }
  // Not known yet: a stored key that no listed community answers comes first. It can be
  // the official one; the ceiling bounds the wait if it is a community the person left.
  return primeiraPresente !== 0
}
