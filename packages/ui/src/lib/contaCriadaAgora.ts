import { impressaoDoEndereco } from "./impressaoDoEndereco.js"

/**
 * "This account was created in this session" (1.4.16, F10a).
 *
 * The gate no longer asks for the account file right after the account is
 * created. While this mark is there, the file banner (`FaixaDoFicheiro`) stays
 * hidden. The mark goes when the account sends its first message on this
 * device, and the banner shows. In `sessionStorage`, so a new session of the
 * browser has no mark and the banner shows as before. By the address
 * fingerprint, like `ficheiroDaConta.ts`: the storage is not encrypted.
 */
export const CONTA_CRIADA_AGORA_KEY = "orwell.contaCriadaAgora"

/** Fired on `window` when the mark goes: the banner counts again. */
export const CONTA_CRIADA_MUDOU = "orwell:conta-criada-mudou"

type Guarda = Pick<Storage, "getItem" | "setItem" | "removeItem">

function guardaDaSessao(): Guarda | null {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage
  } catch {
    return null
  }
}

function lidas(guarda: Pick<Storage, "getItem">): string[] {
  const bruto = JSON.parse(guarda.getItem(CONTA_CRIADA_AGORA_KEY) ?? "[]") as unknown
  return Array.isArray(bruto) ? bruto.filter((item): item is string => typeof item === "string") : []
}

/** Never throws: without storage, the banner shows as before. */
export async function marcarContaCriadaAgora(address: string, guarda: Guarda | null = guardaDaSessao()): Promise<void> {
  if (!guarda) return
  try {
    const impressao = await impressaoDoEndereco(address)
    const actuais = lidas(guarda).filter((item) => item !== impressao)
    guarda.setItem(CONTA_CRIADA_AGORA_KEY, JSON.stringify([...actuais, impressao]))
  } catch {
    // Storage locked: the banner shows at once, as before 1.4.16.
  }
}

/** Whether this account was created in this session and has sent no message here yet. False when it cannot tell. */
export async function contaCriadaAgora(address: string, guarda: Guarda | null = guardaDaSessao()): Promise<boolean> {
  if (!guarda) return false
  try {
    if (guarda.getItem(CONTA_CRIADA_AGORA_KEY) === null) return false
    return lidas(guarda).includes(await impressaoDoEndereco(address))
  } catch {
    return false
  }
}

/** The account sent a message on this device: the mark goes. Cheap when there is no mark, which is almost always. */
export async function contaEnviouMensagem(address: string, guarda: Guarda | null = guardaDaSessao()): Promise<void> {
  if (!guarda) return
  try {
    if (guarda.getItem(CONTA_CRIADA_AGORA_KEY) === null) return
    const impressao = await impressaoDoEndereco(address)
    const actuais = lidas(guarda)
    if (!actuais.includes(impressao)) return
    const resto = actuais.filter((item) => item !== impressao)
    if (resto.length === 0) guarda.removeItem(CONTA_CRIADA_AGORA_KEY)
    else guarda.setItem(CONTA_CRIADA_AGORA_KEY, JSON.stringify(resto))
    if (typeof window !== "undefined") window.dispatchEvent(new Event(CONTA_CRIADA_MUDOU))
  } catch {
    // Storage locked: nothing to clear.
  }
}
