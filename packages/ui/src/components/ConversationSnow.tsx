import { useEffect, type RefObject } from "react"
import type { GreetingBurst } from "../hooks/useGreetingSnow.js"
import { browserSnowEnvironment, Snowfall, type SnowArea, type SnowEnvironment } from "../lib/snow.js"

/**
 * About 3 s of snow over a conversation, after a seasonal greeting (1.4.14,
 * item C). `useGreetingSnow` decides when; this draws it.
 *
 * The canvas goes in `body`, `position: fixed` over the conversation's
 * scroller, and follows it if it moves (a keyboard opening, a resize). Not
 * inside the scroller, where it would scroll away with the lines, and not
 * beside it, where it would be one more item in the conversation's layout:
 * from `body` it shifts nothing, takes no pointer (`pointer-events: none`) and
 * no focus, and screen readers do not see it (`aria-hidden`). Above the side
 * panels (`--z-panel`, 10), below sheets, menus and toasts (`--z-overlay`, 100
 * and up): a dialog opened in those 3 s is not snowed on.
 */

export const CONVERSATION_SNOW_MS = 3000
export const CONVERSATION_SNOW_FADE_MS = 800
export const CONVERSATION_MAX_FLAKES = 70
const Z_INDEX = 50

let environment: SnowEnvironment = browserSnowEnvironment
let current: Snowfall | null = null

/** Tests only: the snowfall on screen now, if any. */
export function conversationSnow(): Snowfall | null {
  return current
}

/** Tests only: the page's canvas, clock and frames. Null puts the browser's back. */
export function setConversationSnowEnvironment(next: SnowEnvironment | null): void {
  environment = next ?? browserSnowEnvironment
}

export function ConversationSnow({ burst, target }: { burst: GreetingBurst | null; target: RefObject<HTMLElement | null> }): null {
  useEffect(() => {
    if (!burst) return
    const element = target.current
    if (!element || !environment.supported()) return
    const area = (): SnowArea | null => {
      if (!element.isConnected) return null
      const r = element.getBoundingClientRect()
      return { left: r.left, top: r.top, width: r.width, height: r.height }
    }
    const snowfall = new Snowfall(
      {
        maxFlakes: CONVERSATION_MAX_FLAKES,
        area,
        durationMs: CONVERSATION_SNOW_MS,
        fadeOutMs: CONVERSATION_SNOW_FADE_MS,
        zIndex: Z_INDEX,
        minSpeed: 0.22,
        maxSpeed: 0.42,
      },
      environment,
    )
    document.body.append(snowfall.canvas)
    snowfall.start()
    current = snowfall
    return () => {
      snowfall.stop()
      if (current === snowfall) current = null
    }
  }, [burst, target])
  return null
}
