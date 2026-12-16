import type { TamanhoDoTexto } from "../../tema-cedo.js"

/**
 * The fixed heights of a member row in the windowed list, in px, for each text
 * size (1.4.16, F12 and F15). `duas`: a row of one or two lines (name, and the
 * role or the state). `tres`: a row with a role AND a state.
 *
 * Measured in Chromium at 1x, 1.25x and 1.5x, 320 and 1280 px, dark and light
 * (`MemberPanel.estado.medida.test.tsx`), the natural rows are: Small 40 and
 * 50, Normal 40 and 53, Large 43 and 60, Very large 47 and 65. Each value here
 * leaves a few pixels above that. Normal keeps the 44 px of before. The sheet
 * pins the same numbers (`.member-janela > li` in `screens.css`).
 */
export const ALTURAS_DA_LINHA: Record<TamanhoDoTexto, { duas: number; tres: number }> = {
  0: { duas: 44, tres: 56 },
  1: { duas: 44, tres: 60 },
  2: { duas: 48, tres: 64 },
  3: { duas: 52, tres: 70 },
}
