import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render as baseRender } from "@testing-library/react"
import type { Profile } from "../../bridge.js"
import type { ChatMessage } from "../../types.js"
import { strings } from "../../strings.js"
import { ToastProvider } from "../../components/Toast.js"
import { Timeline } from "./Timeline.js"

/**
 * The screen reader and new messages (1.4.16, F11). The list is a quiet log
 * with a label; a separate live region says one line per new message.
 */
const render = (ui: React.ReactElement): ReturnType<typeof baseRender> => baseRender(ui, { wrapper: ToastProvider })
afterEach(cleanup)
const noop = (): void => {}
const nomes: Record<string, string> = { "@eu:s": "Eu", "@bruno:s": "Bruno", "@carla:s": "Carla" }
const props = (over: Partial<React.ComponentProps<typeof Timeline>>): React.ComponentProps<typeof Timeline> => ({
  channel: "!c:s",
  conversa: "!c:s/geral",
  nomeDaLista: "geral",
  messages: [],
  pending: [],
  onRetry: noop,
  onDiscard: noop,
  me: "@eu:s",
  nameFor: (s) => nomes[s] ?? s,
  directory: new Map<string, Profile>(),
  ...over,
})
const linha = (seq: number, sender: string, body: string, aoVivo?: boolean): ChatMessage => ({
  channel: "!c:s",
  seq,
  sender,
  ...(aoVivo === undefined ? {} : { aoVivo }),
  payload: { t: "message", id: `id-${seq}`, sentAt: seq * 1000, body },
})
const regiao = (): HTMLElement => {
  const el = document.querySelector<HTMLElement>('[role="log"][aria-live="polite"]')
  if (!el) throw new Error("no live region")
  return el
}

describe("the message list and the screen reader", () => {
  it("the list is a log with a label and is not live", () => {
    render(<Timeline {...props({ messages: [linha(1, "@bruno:s", "olá")] })} />)
    const lista = document.querySelector<HTMLElement>(".timeline")!
    expect(lista.getAttribute("role")).toBe("log")
    expect(lista.getAttribute("aria-live")).toBe("off")
    expect(lista.getAttribute("aria-label")).toBe(strings.leitorDeEcra.lista("geral"))
    // The live region is apart from the list, and says nothing at the start.
    expect(lista.contains(regiao())).toBe(false)
    expect(regiao().getAttribute("aria-relevant")).toBe("additions")
    expect(regiao().textContent).toBe("")
  })

  it("a live message of another person adds a line to the live region", () => {
    const antes = [linha(1, "@bruno:s", "olá")]
    const { rerender } = render(<Timeline {...props({ messages: antes })} />)
    rerender(<Timeline {...props({ messages: [...antes, linha(2, "@carla:s", "**bom** dia", true)] })} />)
    expect(regiao().textContent).toBe(strings.leitorDeEcra.linha("Carla", "bom dia"))
  })

  it("an own message adds none", () => {
    const antes = [linha(1, "@bruno:s", "olá")]
    const { rerender } = render(<Timeline {...props({ messages: antes })} />)
    rerender(<Timeline {...props({ messages: [...antes, linha(2, "@eu:s", "minha", true)] })} />)
    expect(regiao().textContent).toBe("")
  })

  it("loading older messages adds none", () => {
    const antes = [linha(10, "@bruno:s", "olá")]
    const { rerender } = render(<Timeline {...props({ messages: antes })} />)
    // Older lines come in above: from the vault, and some that arrived live earlier in this visit.
    const antigas = [linha(7, "@carla:s", "velha"), linha(8, "@carla:s", "velha ao vivo", true), linha(9, "@bruno:s", "outra")]
    rerender(<Timeline {...props({ messages: [...antigas, ...antes], canLoadOlder: true })} />)
    expect(regiao().textContent).toBe("")
  })

  it("a message that arrives while catching up adds none", () => {
    const antes = [linha(1, "@bruno:s", "olá")]
    const { rerender } = render(<Timeline {...props({ messages: antes })} />)
    rerender(<Timeline {...props({ messages: [...antes, linha(2, "@carla:s", "do passado")] })} />)
    expect(regiao().textContent).toBe("")
  })

  it("a blocked person adds none", () => {
    const antes = [linha(1, "@bruno:s", "olá")]
    const ocultar = (m: ChatMessage): boolean => m.sender === "@carla:s"
    const { rerender } = render(<Timeline {...props({ messages: antes, ocultar })} />)
    rerender(<Timeline {...props({ messages: [...antes, linha(2, "@carla:s", "escondida", true)], ocultar })} />)
    expect(regiao().textContent).toBe("")
  })

  it("an edit adds none", () => {
    const antes = [linha(1, "@bruno:s", "olá"), linha(2, "@carla:s", "primeira", true)]
    const { rerender } = render(<Timeline {...props({ messages: antes })} />)
    const base = linha(2, "@carla:s", "primeira, editada", true)
    const editada: ChatMessage = { ...base, payload: { ...base.payload, editedAt: 5 } }
    rerender(<Timeline {...props({ messages: [antes[0]!, editada] })} />)
    expect(regiao().textContent).toBe("")
  })

  it("changing room empties the region", () => {
    const antes = [linha(1, "@bruno:s", "olá")]
    const { rerender } = render(<Timeline {...props({ messages: antes })} />)
    rerender(<Timeline {...props({ messages: [...antes, linha(2, "@carla:s", "nova", true)] })} />)
    expect(regiao().textContent).not.toBe("")
    rerender(<Timeline {...props({ conversa: "!c:s/outra", nomeDaLista: "outra", messages: [linha(30, "@bruno:s", "lá", true)] })} />)
    expect(regiao().textContent).toBe("")
    expect(document.querySelector(".timeline")!.getAttribute("aria-label")).toBe(strings.leitorDeEcra.lista("outra"))
  })
})
