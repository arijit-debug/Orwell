/**
 * The colour theme, readable before anything else loads.
 *
 * This module imports nothing, on purpose: the web builds it into the tiny
 * script that runs in the `<head>` before the first frame (`apps/web/src/
 * lingua-cedo.ts`), next to the language, and that script must stay small.
 * `usePrefs.ts` re-exports everything here, so the rest of the app has one
 * place to import from.
 */

/** Where the device preferences live. Re-exported by `usePrefs.ts`. */
export const PREFS_KEY = "enclave.prefs"

/**
 * The colour theme of this device: dark, light, whatever the system says, or
 * Aurora.
 *
 * Dark is the default, for everyone, including whoever updates: nobody wakes
 * up to a white screen. "sistema" follows `prefers-color-scheme` live, in CSS,
 * with no JavaScript listener (`tokens.css`), between dark and light. "aurora"
 * is the 1.3.19 skin (aurora, rain, tinted glass), kept as a theme to choose
 * (`styles/aurora.gen.css`). A choice about this device only: it is not sent
 * to the account, like the language.
 */
export type Tema = "escuro" | "claro" | "sistema" | "aurora"
export const TEMAS: readonly Tema[] = ["escuro", "claro", "sistema", "aurora"]
export const TEMA_POR_OMISSAO: Tema = "escuro"

/** Anything that is not a known theme reads as the default. */
export function temaValido(valor: unknown): Tema {
  return valor === "claro" || valor === "sistema" || valor === "aurora" ? valor : TEMA_POR_OMISSAO
}

/**
 * The text size of this device (1.4.16, P16.3): 0 Small, 1 Normal (today's
 * size, the default), 2 Large, 3 Very large. `tokens.css` sets the six font
 * tokens for each step on `html[data-texto]`. A choice about this device
 * only, like the theme: it is not sent to the account.
 */
export type TamanhoDoTexto = 0 | 1 | 2 | 3
export const TAMANHOS_DO_TEXTO: readonly TamanhoDoTexto[] = [0, 1, 2, 3]
export const TAMANHO_POR_OMISSAO: TamanhoDoTexto = 1

/** Anything that is not one of the four steps reads as Normal. */
export function tamanhoValido(valor: unknown): TamanhoDoTexto {
  return valor === 0 || valor === 1 || valor === 2 || valor === 3 ? valor : TAMANHO_POR_OMISSAO
}

/**
 * Put the stored theme on the root before the first paint.
 *
 * The web calls it from `lingua-cedo.ts`; the desktop app at the top of the
 * renderer entry. Without it, someone on the light theme would see the dark
 * one for a frame, until `applyPrefs` runs after mount. The text size goes on
 * the root here too (1.4.16), so the gate already has it. Never throws:
 * blocked storage or junk means the defaults.
 */
export function aplicarTemaCedo(storage?: Pick<Storage, "getItem">): void {
  let tema = TEMA_POR_OMISSAO
  let tamanho = TAMANHO_POR_OMISSAO
  try {
    const raw = (storage ?? localStorage).getItem(PREFS_KEY)
    if (raw) {
      const guardado = JSON.parse(raw) as { tema?: unknown; tamanhoDoTexto?: unknown } | null
      tema = temaValido(guardado?.tema)
      tamanho = tamanhoValido(guardado?.tamanhoDoTexto)
    }
  } catch {
    // Storage blocked or junk: the defaults.
  }
  document.documentElement.dataset.theme = tema
  document.documentElement.dataset.texto = String(tamanho)
}
