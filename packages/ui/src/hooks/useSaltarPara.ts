import { useCallback, useEffect, useState } from "react"
import { MAXIMO_DE_RECENTES } from "../lib/saltarPara.js"

/**
 * The state of "Go to" (Mod+K, 1.4.16): whether it is open, and the places
 * opened in this session, the last first.
 *
 * `aberta` is the key of what is open now (`chaveDoSaltoSala`, `chaveDoSaltoPessoa`),
 * or `null`. The recent list lives in memory only: it is gone on lock, on
 * sign-out and on another account (`conta`), and it is never written to disk.
 */
export function useSaltarPara(aberta: string | null, conta: string | null): {
  aberto: boolean
  abrir: () => void
  fechar: () => void
  recentes: readonly string[]
} {
  const [aberto, setAberto] = useState(false)
  const [recentes, setRecentes] = useState<string[]>([])

  useEffect(() => {
    setRecentes([])
    setAberto(false)
  }, [conta])

  useEffect(() => {
    if (aberta === null) return
    setRecentes((actuais) =>
      actuais[0] === aberta ? actuais : [aberta, ...actuais.filter((chave) => chave !== aberta)].slice(0, MAXIMO_DE_RECENTES),
    )
  }, [aberta])

  const abrir = useCallback(() => setAberto(true), [])
  const fechar = useCallback(() => setAberto(false), [])
  return { aberto, abrir, fechar, recentes }
}
