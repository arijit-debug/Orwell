import { seasonalSnowAllowed } from "../../lib/seasonal.js"
import { browserSnowEnvironment, Snowfall, type SnowArea, type SnowEnvironment } from "../../lib/snow.js"

/**
 * Snow on the opening screen (1.4.14, item A).
 *
 * In the season (`epocaDeInverno`), with "Seasonal touches" on, light snow falls slowly over the opening
 * screen, on the web, the installed app and the desktop. It lasts as long as
 * the opening is on screen and goes with it. Until 1.4.16 a little snow also
 * sat on the top bar of the Orwell mark; it did not follow the mark's
 * animation, and it left (F18). Only the falling snow stays.
 *
 * One snowfall for the whole opening, kept here and not in `Splash`: the splash
 * mounts several times in a row (the gate's, `Unlock`'s, `App`'s), and each one
 * starting its own snow would make the flakes jump. The life cycle follows
 * `abertura-viva.ts`, which calls in at three points:
 *
 * - a splash mounted (`splashSnowMounted`): the canvas goes over the page and
 *   the snow runs, the same flakes as before if it was already running;
 * - the last splash left and its copy holds the screen for its last moments
 *   (`splashSnowFollowsVeil`): the canvas moves into the copy, so it stays on
 *   top and fades with it;
 * - the copy is gone, which is when loading has ended (`stopSplashSnow`): the
 *   loop stops and the canvas goes.
 *
 * The first frames of a web start come from the HTML (`abertura-no-html.ts`)
 * before any script: those are drawn without snow, which starts when the
 * bundle's first splash mounts, about a second later.
 */

/** The most flakes the opening draws (halved under reduced motion). */
export const SPLASH_MAX_FLAKES = 60

/** Above the opening's exit copy (`.abertura-veu`, 9000 in `pele.css`). */
const Z_INDEX = 9001

let environment: SnowEnvironment = browserSnowEnvironment
let snowfall: Snowfall | null = null

function viewport(): SnowArea | null {
  if (typeof window === "undefined") return null
  return { left: 0, top: 0, width: window.innerWidth, height: window.innerHeight }
}

/** The opening's snowfall, if any. */
export function splashSnow(): Snowfall | null {
  return snowfall
}

/** A splash mounted: snow over it, in the season. */
export function splashSnowMounted(): void {
  if (typeof document === "undefined" || !document.body) return
  if (!snowfall) {
    if (!seasonalSnowAllowed() || !environment.supported()) return
    snowfall = new Snowfall(
      { maxFlakes: SPLASH_MAX_FLAKES, area: viewport, zIndex: Z_INDEX, minSpeed: 0.05, maxSpeed: 0.13 },
      environment,
    )
  }
  if (snowfall.canvas.parentElement !== document.body) document.body.append(snowfall.canvas)
  snowfall.start()
}

/** The last splash left, and its copy holds the screen: the snow goes with the copy. */
export function splashSnowFollowsVeil(veil: HTMLElement): void {
  if (!snowfall) return
  veil.append(snowfall.canvas)
  snowfall.start()
}

/** Loading has ended and the opening is gone: so is the snow. */
export function stopSplashSnow(): void {
  snowfall?.stop()
  snowfall = null
}

/** Tests only: the page's canvas, clock and frames. Null puts the browser's back. */
export function setSplashSnowEnvironment(next: SnowEnvironment | null): void {
  stopSplashSnow()
  environment = next ?? browserSnowEnvironment
}
