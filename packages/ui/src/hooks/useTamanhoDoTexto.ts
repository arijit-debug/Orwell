import { useEffect, useState } from "react"
import { tamanhoValido, type TamanhoDoTexto } from "../tema-cedo.js"

const ler = (): TamanhoDoTexto =>
  typeof document === "undefined" ? 1 : tamanhoValido(Number(document.documentElement.dataset.texto ?? "1"))

/**
 * The text size on screen now (1.4.16): the root's `data-texto`, as
 * `applyPrefs` and `aplicarTemaCedo` write it. For the few places that need
 * the size in JavaScript, like the fixed row heights of a windowed list. It
 * follows the attribute, so a change in Settings reaches them at once.
 */
export function useTamanhoDoTexto(): TamanhoDoTexto {
  const [tamanho, setTamanho] = useState(ler)
  useEffect(() => {
    if (typeof MutationObserver !== "function") return
    const observador = new MutationObserver(() => setTamanho(ler()))
    observador.observe(document.documentElement, { attributes: true, attributeFilter: ["data-texto"] })
    setTamanho(ler())
    return () => observador.disconnect()
  }, [])
  return tamanho
}
