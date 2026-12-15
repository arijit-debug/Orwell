import { seasonalSnowAllowed } from "../../lib/seasonal.js"
import { browserSnowEnvironment, Snowfall, type SnowArea, type SnowColours, type SnowEnvironment } from "../../lib/snow.js"

/**
 * Snow on the opening screen (1.4.14, item A).
 *
 * In the season (`epocaDeInverno`), with "Seasonal touches" on, light snow falls slowly over the opening
 * screen, on the web, the installed app and the desktop, and a little snow sits
 * on the top bar of the Orwell mark. It lasts as long as the opening is on
 * screen and goes with it.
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

/**
 * The bars of the mark, on its 24-unit grid (`MARCA_CHEIA[0]` in
 * `marca.gen.ts`): the top bar runs from x 4.26 to 18.14, and its top edge is
 * at y 1.5. The cap sits on that edge.
 */
const TOP_BAR = { left: 4.26, right: 18.14, top: 1.5 } as const

/** The lumps of the cap, left to right: a fixed pattern, so the cap is the same on every start and on every frame. */
const LUMPS = [0.75, 1.05, 0.9, 1.2, 0.95, 1.1, 0.8] as const

/** A little snow on the top bar of the mark, drawn over the mark wherever it is on screen. */
function drawCap(ctx: CanvasRenderingContext2D, colours: SnowColours, area: SnowArea): void {
  if (typeof document === "undefined") return
  // The last one is the one on top: the exit copy, once the splash has left.
  const marks = document.querySelectorAll(".abertura-marca")
  const mark = marks[marks.length - 1]
  if (!mark) return
  const rect = mark.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return
  const unit = rect.width / 24
  const x0 = rect.left - area.left + TOP_BAR.left * unit
  const x1 = rect.left - area.left + TOP_BAR.right * unit
  const base = rect.top - area.top + TOP_BAR.top * unit
  const step = (x1 - x0) / LUMPS.length
  const shape = (dy: number, grow: number): void => {
    ctx.beginPath()
    ctx.moveTo(x0 + unit * 0.35 - grow, base + dy + grow)
    LUMPS.forEach((lump, i) => {
      const cx = x0 + step * (i + 0.5)
      const r = Math.max(unit * 0.45, step * 0.55) * lump * 0.62 + grow
      ctx.moveTo(cx + r, base + dy)
      ctx.arc(cx, base + dy, r, Math.PI, 0, false)
    })
    // The strip that rests on the bar, inset from the bar's rounded ends.
    ctx.rect(x0 + unit * 0.35 - grow, base + dy - unit * 0.15 - grow, x1 - x0 - unit * 0.7 + grow * 2, unit * 0.45 + grow * 2)
    ctx.fill()
  }
  // A thin shadow first, so the white reads against a white bar (Dark) and a pale page (Light).
  ctx.fillStyle = colours.capEdge
  shape(unit * 0.12, unit * 0.08)
  ctx.fillStyle = colours.cap
  shape(0, 0)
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
      { maxFlakes: SPLASH_MAX_FLAKES, area: viewport, zIndex: Z_INDEX, decorate: drawCap, minSpeed: 0.05, maxSpeed: 0.13 },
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
