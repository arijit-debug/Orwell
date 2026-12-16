import { describe, expect, it } from "vitest"
import type { ChatMessage } from "../types.js"
import { ultimaMensagemPropria } from "./ultimaMensagemPropria.js"

const CANAL = "!lagar:casa.pt"
const EU = "@eu:casa.pt"
const ANA = "@ana:casa.pt"

let seq = 0
const dita = (id: string, body: string, sender = EU, extra: Partial<ChatMessage["payload"]> = {}): ChatMessage => ({
  channel: CANAL,
  seq: ++seq,
  sender,
  payload: { t: "message", id, body, sentAt: seq, ...extra },
})

describe("ultimaMensagemPropria", () => {
  it("the newest own text message", () => {
    const mensagens = [dita("a", "first"), dita("b", "hello", ANA), dita("c", "second"), dita("d", "later", ANA)]
    expect(ultimaMensagemPropria(mensagens, EU)?.payload.id).toBe("c")
  })

  it("skips polls, deleted messages and messages of other people", () => {
    const mensagens = [
      dita("a", "the one"),
      dita("b", "", EU, { poll: { question: "Lunch?", options: ["yes", "no"] } } as Partial<ChatMessage["payload"]>),
      dita("c", "removed", EU, { moderada: true }),
      dita("d", "gone"),
      { channel: CANAL, seq: ++seq, sender: EU, payload: { t: "redact", target: "d" } } as ChatMessage,
      dita("e", "", EU),
      { channel: CANAL, seq: ++seq, sender: EU, payload: { t: "message", body: "no id" } } as ChatMessage,
      dita("f", "not mine", ANA),
    ]
    expect(ultimaMensagemPropria(mensagens, EU)?.payload.id).toBe("a")
  })

  it("null when there is none", () => {
    expect(ultimaMensagemPropria([], EU)).toBeNull()
    expect(ultimaMensagemPropria([dita("a", "hi", ANA)], EU)).toBeNull()
    expect(ultimaMensagemPropria([dita("a", "hi")], null)).toBeNull()
  })
})
