/**
 * Falling snow on a canvas, for the seasonal touches (1.4.14).
 *
 * Two places use it: the opening screen (`screens/gate/splashSnow.ts`), which
 * snows for as long as it shows, and a conversation where someone just wished
 * the group happy holidays (`components/ConversationSnow.tsx`), which gets a
 * 3 s burst. Both are decoration only: the canvas is `aria-hidden`, takes no
 * pointer and no focus, and sits `position: fixed` over its area, so nothing
 * below it moves.
 *
 * The cost is kept low on purpose:
 *
 * - one canvas, one path, one `fill()` per frame, whatever the flake count;
 * - the flake count is capped by the caller, and halved under reduced motion;
 * - the backing store follows `devicePixelRatio` up to 2, and gives up
 *   resolution on a very large canvas before it gives up frames (`drawingRatio`);
 * - nothing runs while the page is hidden: the loop stops on
 *   `visibilitychange` and picks up where it was when the page comes back;
 * - time-based steps, so a 120 Hz screen does not snow twice as fast.
 *
 * Reduced motion (the rule for every animation in Orwell): the snow
 * still falls, slower and with fewer flakes. It never stops.
 */

/** One flake. Position in fractions of the area; radius and sway in CSS px; speed in area heights per second. */
export interface Flake {
  x: number
  y: number
  r: number
  v: number
  sway: number
  phase: number
}

/** Under reduced motion the snow falls at this fraction of its speed. Never zero. */
export const REDUCED_MOTION_SPEED = 0.35

/** Under reduced motion this fraction of the flakes falls. Never zero. */
export const REDUCED_MOTION_FLAKES = 0.5

/** The backing store never goes above this many device pixels per CSS pixel. */
const MAX_RATIO = 2

/** Nor above this many device pixels in all: a 4K screen at 2x would be 33 million. */
const MAX_PIXELS = 4_000_000

/** The longest step one frame may take, in seconds: a stalled tab does not teleport the flakes. */
const MAX_STEP_S = 0.1

/** How fast and how many, for this motion setting. */
export function snowSettings(reduced: boolean, maxFlakes: number): { speed: number; count: number } {
  const cap = Math.max(1, Math.floor(maxFlakes))
  if (!reduced) return { speed: 1, count: cap }
  return { speed: REDUCED_MOTION_SPEED, count: Math.max(1, Math.round(cap * REDUCED_MOTION_FLAKES)) }
}

export interface FlakeOptions {
  random?: () => number
  /** Where the flakes start, top and bottom, in area heights. A burst starts some above the area. */
  top?: number
  bottom?: number
  /** Fall speed range, in area heights per second. */
  minSpeed?: number
  maxSpeed?: number
}

export function makeFlakes(count: number, options: FlakeOptions = {}): Flake[] {
  const { random = Math.random, top = 0, bottom = 1, minSpeed = 0.05, maxSpeed = 0.14 } = options
  const flakes: Flake[] = []
  for (let i = 0; i < count; i++) {
    flakes.push({
      x: random(),
      y: top + random() * (bottom - top),
      r: 0.7 + random() * 1.8,
      v: minSpeed + random() * (maxSpeed - minSpeed),
      sway: 3 + random() * 8,
      phase: random() * Math.PI * 2,
    })
  }
  return flakes
}

/**
 * Moves every flake down by `dt` seconds at `speed`.
 *
 * `wrap`: an endless snowfall (the opening) sends a flake that left at the
 * bottom back to the top; a burst lets it go.
 */
export function stepFlakes(flakes: Flake[], dt: number, speed: number, wrap: boolean, random: () => number = Math.random): void {
  for (const flake of flakes) {
    flake.y += flake.v * speed * dt
    if (wrap && flake.y > 1.03) {
      flake.y = -0.03
      flake.x = random()
    }
  }
}

/** Device pixels per CSS pixel for a canvas of this CSS size: `devicePixelRatio`, between 1 and 2, and within `MAX_PIXELS`. */
export function drawingRatio(devicePixelRatio: number, width: number, height: number): number {
  let ratio = Math.min(MAX_RATIO, Math.max(1, Number.isFinite(devicePixelRatio) ? devicePixelRatio : 1))
  const area = Math.max(1, width * height)
  if (area * ratio * ratio > MAX_PIXELS) ratio = Math.max(1, Math.sqrt(MAX_PIXELS / area))
  return ratio
}

export interface SnowColours {
  /** The background behind the snow is light (the Light theme). */
  light: boolean
  flake: string
  cap: string
  capEdge: string
}

/**
 * The snow's colours for the background it falls on.
 *
 * White snow on Dark and Aurora; on Light, white would vanish, so the flakes
 * turn a soft slate blue. Read from the computed background and not from the
 * theme's name, so a theme added later is covered without a line here.
 */
export function snowColours(background: string): SnowColours {
  const partes = /rgba?\(([^)]+)\)/.exec(background)?.[1]?.split(/[\s,/]+/).filter(Boolean).map(Number)
  const [r, g, b, a = 1] = partes ?? []
  const legivel = r !== undefined && g !== undefined && b !== undefined && [r, g, b, a].every(Number.isFinite) && a > 0
  const luminancia = legivel ? (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255 : 0
  const light = luminancia > 0.6
  return light
    ? { light, flake: "rgba(92, 116, 156, 0.55)", cap: "#ffffff", capEdge: "rgba(60, 72, 96, 0.35)" }
    : { light, flake: "rgba(255, 255, 255, 0.82)", cap: "#f4f8ff", capEdge: "rgba(6, 10, 24, 0.45)" }
}

/** What the snow needs from the page. Swapped in tests, where jsdom has no canvas. */
export interface SnowEnvironment {
  supported: () => boolean
  context: (canvas: HTMLCanvasElement) => CanvasRenderingContext2D | null
  requestFrame: (callback: () => void) => number
  cancelFrame: (handle: number) => void
  now: () => number
  reducedMotion: () => boolean
  pixelRatio: () => number
}

export const browserSnowEnvironment: SnowEnvironment = {
  supported: () =>
    typeof document !== "undefined" &&
    typeof HTMLCanvasElement !== "undefined" &&
    typeof requestAnimationFrame === "function" &&
    // jsdom (every other UI test) has a canvas element and no 2D context, and
    // says so on the console when asked. No snow there.
    !(typeof navigator !== "undefined" && /jsdom/i.test(navigator.userAgent)),
  context: (canvas) => {
    try {
      return canvas.getContext("2d")
    } catch {
      return null
    }
  },
  requestFrame: (callback) => requestAnimationFrame(callback),
  cancelFrame: (handle) => cancelAnimationFrame(handle),
  now: () => performance.now(),
  reducedMotion: () => {
    try {
      return window.matchMedia("(prefers-reduced-motion: reduce)").matches
    } catch {
      return false
    }
  },
  pixelRatio: () => (typeof window === "undefined" ? 1 : window.devicePixelRatio || 1),
}

/** A rectangle on the viewport, in CSS px. */
export interface SnowArea {
  left: number
  top: number
  width: number
  height: number
}

export interface SnowfallOptions {
  /** The most flakes this snowfall may draw (halved under reduced motion). */
  maxFlakes: number
  /** Where to snow, read every frame: the area may move (a keyboard opening, a resize). Null skips the frame. */
  area: () => SnowArea | null
  /** A burst ends on its own after this long; absent, it snows until stopped. */
  durationMs?: number
  /** The last part of a burst fades out instead of cutting. */
  fadeOutMs?: number
  /** Stacking order of the fixed canvas. */
  zIndex: number
  /** Fall speed range, area heights per second. */
  minSpeed?: number
  maxSpeed?: number
  /** Drawn after the flakes. The context is in CSS px with its origin at the area's top left; `area` is where that is on the viewport. */
  decorate?: (ctx: CanvasRenderingContext2D, colours: SnowColours, area: SnowArea) => void
  /** A burst ended (time up, or the page was hidden). Not called on `stop()`. */
  onEnd?: () => void
}

/**
 * One snowfall on its own canvas.
 *
 * The caller puts `canvas` in the document (and may move it: the opening hands
 * it to its exit copy); `start()` runs the loop, `stop()` ends it and takes the
 * canvas out. A frame that finds the canvas out of the document stops the loop
 * on its own, so a snowfall never runs for nobody.
 */
export class Snowfall {
  readonly canvas: HTMLCanvasElement
  readonly speed: number
  readonly flakes: Flake[]
  readonly #options: SnowfallOptions
  readonly #env: SnowEnvironment
  readonly #burst: boolean
  #ctx: CanvasRenderingContext2D | null = null
  #handle: number | null = null
  #last = 0
  #elapsedMs = 0
  #colours: SnowColours | null = null
  #size = { width: 0, height: 0, ratio: 0 }
  #listening = false

  constructor(options: SnowfallOptions, env: SnowEnvironment = browserSnowEnvironment) {
    this.#options = options
    this.#env = env
    this.#burst = options.durationMs !== undefined
    const settings = snowSettings(env.reducedMotion(), options.maxFlakes)
    this.speed = settings.speed
    this.flakes = makeFlakes(settings.count, {
      // A burst starts with some flakes already in view and the rest above, so
      // the snow is there at once and keeps coming for the whole burst.
      top: this.#burst ? -0.7 : 0,
      bottom: this.#burst ? 0.55 : 1,
      ...(options.minSpeed !== undefined ? { minSpeed: options.minSpeed } : {}),
      ...(options.maxSpeed !== undefined ? { maxSpeed: options.maxSpeed } : {}),
    })
    const canvas = document.createElement("canvas")
    canvas.setAttribute("aria-hidden", "true")
    canvas.className = "neve"
    const s = canvas.style
    s.position = "fixed"
    s.pointerEvents = "none"
    s.zIndex = String(options.zIndex)
    s.left = "0px"
    s.top = "0px"
    s.width = "0px"
    s.height = "0px"
    s.margin = "0"
    s.padding = "0"
    s.border = "0"
    s.display = "block"
    this.canvas = canvas
  }

  get running(): boolean {
    return this.#handle !== null
  }

  /** Starts the loop, or resumes it. Safe to call while running. */
  start(): void {
    this.#listen(true)
    if (this.#handle !== null) return
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return
    this.#ctx ??= this.#env.context(this.canvas)
    if (!this.#ctx) return
    this.#colours = snowColours(typeof getComputedStyle === "function" && document.body ? getComputedStyle(document.body).backgroundColor : "")
    this.#last = this.#env.now()
    this.#handle = this.#env.requestFrame(this.#frame)
  }

  /** Ends the loop and takes the canvas out of the document. */
  stop(): void {
    this.#pause()
    this.#listen(false)
    this.canvas.remove()
  }

  #pause(): void {
    if (this.#handle !== null) this.#env.cancelFrame(this.#handle)
    this.#handle = null
  }

  #end(): void {
    this.stop()
    this.#options.onEnd?.()
  }

  readonly #onVisibility = (): void => {
    if (document.visibilityState === "hidden") {
      // A burst is a moment: one that was not seen is over, not saved for later.
      if (this.#burst) this.#end()
      else this.#pause()
      return
    }
    if (this.canvas.isConnected) this.start()
  }

  #listen(on: boolean): void {
    if (on === this.#listening || typeof document === "undefined") return
    this.#listening = on
    if (on) document.addEventListener("visibilitychange", this.#onVisibility)
    else document.removeEventListener("visibilitychange", this.#onVisibility)
  }

  readonly #frame = (): void => {
    this.#handle = null
    if (!this.canvas.isConnected) {
      this.stop()
      return
    }
    const now = this.#env.now()
    const dt = Math.min(MAX_STEP_S, Math.max(0, (now - this.#last) / 1000))
    this.#last = now
    this.#elapsedMs += dt * 1000
    stepFlakes(this.flakes, dt, this.speed, !this.#burst)
    const area = this.#options.area()
    if (area && area.width > 0 && area.height > 0) this.#draw(area)
    const duration = this.#options.durationMs
    if (duration !== undefined && this.#elapsedMs >= duration) {
      this.#end()
      return
    }
    this.#handle = this.#env.requestFrame(this.#frame)
  }

  #draw(area: SnowArea): void {
    const ctx = this.#ctx
    const colours = this.#colours
    if (!ctx || !colours) return
    const s = this.canvas.style
    const left = `${Math.round(area.left)}px`
    const top = `${Math.round(area.top)}px`
    if (s.left !== left) s.left = left
    if (s.top !== top) s.top = top
    const width = Math.round(area.width)
    const height = Math.round(area.height)
    const ratio = drawingRatio(this.#env.pixelRatio(), width, height)
    if (width !== this.#size.width || height !== this.#size.height || ratio !== this.#size.ratio) {
      this.#size = { width, height, ratio }
      s.width = `${width}px`
      s.height = `${height}px`
      this.canvas.width = Math.round(width * ratio)
      this.canvas.height = Math.round(height * ratio)
    }
    ctx.setTransform(ratio, 0, 0, ratio, 0, 0)
    ctx.clearRect(0, 0, width, height)
    const duration = this.#options.durationMs
    const fade = this.#options.fadeOutMs ?? 0
    ctx.globalAlpha =
      duration !== undefined && fade > 0 ? Math.max(0, Math.min(1, (duration - this.#elapsedMs) / fade)) : 1
    const t = this.#elapsedMs / 1000
    ctx.fillStyle = colours.flake
    ctx.beginPath()
    for (const flake of this.flakes) {
      if (flake.y < -0.02 || flake.y > 1.02) continue
      const x = flake.x * width + Math.sin(t * 0.6 * this.speed + flake.phase) * flake.sway
      const y = flake.y * height
      ctx.moveTo(x + flake.r, y)
      ctx.arc(x, y, flake.r, 0, Math.PI * 2)
    }
    ctx.fill()
    this.#options.decorate?.(ctx, colours, area)
    ctx.globalAlpha = 1
  }
}
