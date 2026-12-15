import { act, cleanup, render } from "@testing-library/react"
import { createRef } from "react"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { ConversationSnow, conversationSnow, setConversationSnowEnvironment } from "../components/ConversationSnow.js"
import { greetingSnowGate, setSeasonalTouches, SNOW_ROOM_COOLDOWN_MS } from "../lib/seasonal.js"
import { REDUCED_MOTION_SPEED, type SnowEnvironment } from "../lib/snow.js"
import type { ChatMessage } from "../types.js"
import type { OutboxEntry } from "./useOutbox.js"
import { useGreetingSnow, type GreetingBurst, type GreetingSnowInput } from "./useGreetingSnow.js"

/**
 * Snow after a greeting (1.4.14, item C): when it plays, and when it never does.
 *
 * The hook is driven the way `Timeline` drives it: a conversation key, the
 * messages and the pending sends, the first unread message frozen at entry,
 * and a check for whether a line is on screen.
 */

const ROOM = "chan-1"

let seq = 0
function message(body: string, extra: Partial<ChatMessage> = {}): ChatMessage {
  seq += 1
  return {
    channel: ROOM,
    seq,
    sender: "ana",
    payload: { t: "message", body, id: `m${seq}`, sentAt: 1_000 + seq },
    ...extra,
  }
}

function pendingSend(body: string, id: string): OutboxEntry {
  return { id, channel: ROOM, body, at: Date.now(), state: "sending" } as OutboxEntry
}

let bursts: (GreetingBurst | null)[] = []

function Harness(props: GreetingSnowInput): null {
  bursts.push(useGreetingSnow(props))
  return null
}

const always = (): boolean => true
const base = (messages: ChatMessage[], extra: Partial<GreetingSnowInput> = {}): GreetingSnowInput => ({
  conversa: ROOM,
  messages,
  pending: [],
  firstUnread: null,
  inView: always,
  ...extra,
})

/** How many distinct bursts have played so far. */
function played(): number {
  return new Set(bursts.filter((b) => b !== null).map((b) => b?.id)).size
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date(2026, 11, 20, 18, 0))
  greetingSnowGate.clear()
  localStorage.clear()
  bursts = []
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe("a newly received or newly sent greeting snows", () => {
  it("a greeting that arrives live in the open conversation", () => {
    const history = [message("olá"), message("tudo bem?")]
    const { rerender } = render(<Harness {...base(history)} />)
    expect(played()).toBe(0)
    rerender(<Harness {...base([...history, message("Boas festas a todos!", { aoVivo: true })])} />)
    expect(played()).toBe(1)
  })

  it("a greeting I just sent, as soon as it is pending", () => {
    const history = [message("olá")]
    const { rerender } = render(<Harness {...base(history)} />)
    rerender(<Harness {...base(history, { pending: [pendingSend("Feliz Natal!", "p1")] })} />)
    expect(played()).toBe(1)
  })

  it("a message without a greeting does not", () => {
    const history = [message("olá")]
    const { rerender } = render(<Harness {...base(history)} />)
    rerender(<Harness {...base([...history, message("a natalidade baixou", { aoVivo: true })])} />)
    expect(played()).toBe(0)
  })

  it("a folded message (a blocked person) does not", () => {
    const history = [message("olá")]
    const { rerender } = render(<Harness {...base(history, { hidden: () => true })} />)
    rerender(<Harness {...base([...history, message("Merry Christmas", { aoVivo: true })], { hidden: () => true })} />)
    expect(played()).toBe(0)
  })
})

describe("never for history", () => {
  it("not for the greetings already there when the conversation opens", () => {
    render(<Harness {...base([message("Boas festas"), message("Merry Christmas", { aoVivo: true })])} />)
    expect(played()).toBe(0)
  })

  it("not for older history paged in while scrolling", () => {
    const history = [message("olá")]
    const { rerender } = render(<Harness {...base(history)} />)
    const older = message("Boas festas")
    rerender(<Harness {...base([older, ...history])} />)
    expect(played()).toBe(0)
  })

  it("not for history read from the vault or recovered after the conversation opened", () => {
    const { rerender } = render(<Harness {...base([])} />)
    rerender(<Harness {...base([message("Boas festas"), message("Feliz Natal")])} />)
    expect(played()).toBe(0)
  })
})

describe("the first unread message in view when the conversation opens", () => {
  it("snows when it is a greeting and on screen", () => {
    const greeting = message("Boas festas!")
    render(<Harness {...base([message("olá"), greeting], { firstUnread: `${ROOM}:${greeting.payload.id}` })} />)
    expect(played()).toBe(1)
  })

  it("not when it is out of view", () => {
    const greeting = message("Boas festas!")
    render(<Harness {...base([message("olá"), greeting], { firstUnread: `${ROOM}:${greeting.payload.id}`, inView: () => false })} />)
    expect(played()).toBe(0)
  })

  it("only the first unread one counts, not a later unread greeting", () => {
    const first = message("olá de novo")
    render(<Harness {...base([first, message("Boas festas!")], { firstUnread: `${ROOM}:${first.payload.id}` })} />)
    expect(played()).toBe(0)
  })
})

describe("once per message, once every 30 s per room", () => {
  it("the same message never snows twice, not even on a new visit", () => {
    const greeting = message("Boas festas!")
    const key = `${ROOM}:${greeting.payload.id}`
    const { rerender } = render(<Harness {...base([greeting], { firstUnread: key })} />)
    expect(played()).toBe(1)
    vi.advanceTimersByTime(SNOW_ROOM_COOLDOWN_MS * 2)
    // Away and back: a new visit, the same unread greeting.
    rerender(<Harness {...base([], { conversa: "other" })} />)
    rerender(<Harness {...base([greeting], { firstUnread: key })} />)
    expect(played()).toBe(1)
  })

  it("a second greeting within 30 s in the same room does not snow; after 30 s one does", () => {
    const history = [message("olá")]
    const one = message("Boas festas", { aoVivo: true })
    const two = message("Feliz Natal", { aoVivo: true })
    const three = message("Happy holidays", { aoVivo: true })
    const { rerender } = render(<Harness {...base(history)} />)
    rerender(<Harness {...base([...history, one])} />)
    expect(played()).toBe(1)
    vi.advanceTimersByTime(SNOW_ROOM_COOLDOWN_MS - 1)
    rerender(<Harness {...base([...history, one, two])} />)
    expect(played()).toBe(1)
    vi.advanceTimersByTime(1)
    rerender(<Harness {...base([...history, one, two, three])} />)
    expect(played()).toBe(2)
  })

  it("the echo of my own greeting does not snow again", () => {
    const history = [message("olá")]
    const { rerender } = render(<Harness {...base(history)} />)
    rerender(<Harness {...base(history, { pending: [pendingSend("Boas festas", "eco-1")] })} />)
    const echo: ChatMessage = { channel: ROOM, seq: 99, sender: "me", aoVivo: true, payload: { t: "message", body: "Boas festas", id: "eco-1" } }
    vi.advanceTimersByTime(SNOW_ROOM_COOLDOWN_MS * 2)
    rerender(<Harness {...base([...history, echo])} />)
    expect(played()).toBe(1)
  })
})

describe("nothing plays outside the season", () => {
  it("not a live greeting, not a pending one, not the first unread", () => {
    vi.setSystemTime(new Date(2027, 0, 7, 0, 0))
    const greeting = message("Boas festas!")
    const history = [greeting]
    const { rerender } = render(<Harness {...base(history, { firstUnread: `${ROOM}:${greeting.payload.id}` })} />)
    rerender(<Harness {...base([...history, message("Merry Christmas", { aoVivo: true })], { pending: [pendingSend("Feliz Natal", "p9")] })} />)
    expect(played()).toBe(0)
  })
})

describe("the Seasonal touches setting off", () => {
  it("nothing plays: not a live greeting, not a pending one, not the first unread", () => {
    setSeasonalTouches(false)
    const greeting = message("Boas festas!")
    const history = [greeting]
    const { rerender } = render(<Harness {...base(history, { firstUnread: `${ROOM}:${greeting.payload.id}` })} />)
    rerender(<Harness {...base([...history, message("Merry Christmas", { aoVivo: true })], { pending: [pendingSend("Feliz Natal", "p10")] })} />)
    expect(played()).toBe(0)
  })
})

describe("the snow over the conversation", () => {
  let frames: Map<number, () => void>
  let next: number
  let reduced: boolean
  const environment = (): SnowEnvironment => ({
    supported: () => true,
    context: () => new Proxy({}, { get: () => () => {}, set: () => true }) as CanvasRenderingContext2D,
    requestFrame: (callback) => {
      next += 1
      frames.set(next, callback)
      return next
    },
    cancelFrame: (handle) => {
      frames.delete(handle)
    },
    now: () => Date.now(),
    reducedMotion: () => reduced,
    pixelRatio: () => 3,
  })
  const runFor = (ms: number): void => {
    for (let t = 0; t < ms; t += 16) {
      vi.advanceTimersByTime(16)
      const waiting = [...frames.values()]
      frames.clear()
      for (const frame of waiting) frame()
    }
  }

  beforeEach(() => {
    frames = new Map()
    next = 0
    reduced = false
    setConversationSnowEnvironment(environment())
  })

  afterEach(() => {
    setConversationSnowEnvironment(null)
  })

  function mount(burst: GreetingBurst | null) {
    const target = createRef<HTMLDivElement>()
    const view = render(
      <div>
        <div ref={target} className="timeline" />
        <ConversationSnow burst={burst} target={target} />
      </div>,
    )
    return { target, ...view }
  }

  it("lasts about 3 s and leaves nothing behind", () => {
    mount({ id: 1, conversa: ROOM })
    const canvas = document.body.querySelector("canvas")
    expect(canvas).not.toBeNull()
    runFor(2_000)
    expect(canvas?.isConnected).toBe(true)
    runFor(1_200)
    expect(canvas?.isConnected).toBe(false)
    expect(frames.size).toBe(0)
  })

  it("never takes input, focus or layout: fixed, no pointer, hidden from screen readers, outside the conversation's flow", () => {
    const { target } = mount({ id: 1, conversa: ROOM })
    const focused = document.activeElement
    const canvas = document.body.querySelector("canvas")
    expect(canvas?.parentElement).toBe(document.body)
    expect(target.current?.contains(canvas)).toBe(false)
    expect(canvas?.style.position).toBe("fixed")
    expect(canvas?.style.pointerEvents).toBe("none")
    expect(canvas?.getAttribute("aria-hidden")).toBe("true")
    expect(document.activeElement).toBe(focused)
    expect(document.querySelector("[aria-live]")).toBeNull()
  })

  it("reduced motion: slower, but it moves", () => {
    reduced = true
    mount({ id: 1, conversa: ROOM })
    const snowfall = conversationSnow()
    expect(snowfall?.speed).toBe(REDUCED_MOTION_SPEED)
    expect(snowfall?.speed).toBeGreaterThan(0)
    const before = snowfall?.flakes.map((f) => f.y) ?? []
    runFor(100)
    const after = snowfall?.flakes.map((f) => f.y) ?? []
    expect(after.some((y, i) => y > (before[i] ?? y))).toBe(true)
    expect(frames.size).toBe(1)
  })

  it("a conversation that closes takes its snow with it", () => {
    const view = mount({ id: 1, conversa: ROOM })
    view.unmount()
    expect(document.body.querySelector("canvas")).toBeNull()
    expect(frames.size).toBe(0)
  })

  it("no burst, no canvas", () => {
    mount(null)
    expect(document.body.querySelector("canvas")).toBeNull()
  })

  it("where the page cannot draw (jsdom and the like), nothing is added", () => {
    setConversationSnowEnvironment({ ...environment(), supported: () => false })
    mount({ id: 1, conversa: ROOM })
    expect(document.body.querySelector("canvas")).toBeNull()
    act(() => {})
  })
})
