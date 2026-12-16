/**
 * The zoom of the desktop window (1.4.16, P16.3).
 *
 * The app menu is removed (`Menu.setApplicationMenu(null)` in `index.ts`), and
 * Chromium's zoom keys went with it. The main window listens to
 * `before-input-event` and asks this file: Mod and "+" or "=" goes up, Mod and
 * "-" goes down, Mod and "0" puts it back. Mod is Command on a Mac and Ctrl
 * elsewhere. The level goes from -2 to +4 in steps of 0.5
 * (`webContents.setZoomLevel`), and lives in `zoom.json` in `userData`, like
 * the theme in `tema.json`, so the next start opens with it.
 *
 * No `electron` here: `index.ts` passes the key and the level, so this is
 * tested without a window.
 */

export const NIVEL_MINIMO = -2
export const NIVEL_MAXIMO = 4
export const PASSO_DO_ZOOM = 0.5
/** The file in `userData`. */
export const FICHEIRO_DO_ZOOM = "zoom.json"

/** The part of Electron's `Input` this file reads. */
export interface TeclaDoZoom {
  type: string
  key: string
  control: boolean
  meta: boolean
  alt: boolean
}

/**
 * The new zoom level for a key, or `null` when the key is not a zoom key or
 * the level would not change (at either end).
 */
export function proximoNivel(tecla: TeclaDoZoom, nivel: number, plataforma: NodeJS.Platform): number | null {
  if (tecla.type !== "keyDown" || tecla.alt) return null
  const mod = plataforma === "darwin" ? tecla.meta && !tecla.control : tecla.control && !tecla.meta
  if (!mod) return null
  let novo: number
  if (tecla.key === "+" || tecla.key === "=") novo = Math.min(NIVEL_MAXIMO, nivel + PASSO_DO_ZOOM)
  else if (tecla.key === "-") novo = Math.max(NIVEL_MINIMO, nivel - PASSO_DO_ZOOM)
  else if (tecla.key === "0") novo = 0
  else return null
  if (tecla.key !== "0" && novo === nivel) return null
  return novo
}

/** A level is one of the steps between the two ends. */
function nivelValido(valor: unknown): valor is number {
  return (
    typeof valor === "number" &&
    Number.isFinite(valor) &&
    valor >= NIVEL_MINIMO &&
    valor <= NIVEL_MAXIMO &&
    Number.isInteger(valor / PASSO_DO_ZOOM)
  )
}

/** The stored file, tolerant: missing, junk or out of range is 0. */
export function lerZoomGuardado(texto: string | null): number {
  if (!texto) return 0
  try {
    const nivel = (JSON.parse(texto) as { nivel?: unknown } | null)?.nivel
    return nivelValido(nivel) ? nivel : 0
  } catch {
    return 0
  }
}

export function escreverZoom(nivel: number): string {
  return `${JSON.stringify({ nivel })}\n`
}
