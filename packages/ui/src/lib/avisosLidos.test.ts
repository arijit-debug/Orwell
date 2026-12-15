import { afterEach, describe, expect, it, vi } from "vitest"
import { esquecerAvisosMostrados, fecharAvisosLidos, marcarLidasPelasConversas } from "./avisosLidos.js"
import { registerSystemNoticeHost, showSystemNotice, type AppNotification, type SystemNotice } from "./notifications.js"

/**
 * Notifications read on open (1.4.14). When a conversation or room is
 * read (opened here, or the read mark arrives from another device of the account), every
 * notification for those messages counts as read: the bell's entries, and the system notices
 * still shown for that conversation or room.
 */

const DM = "!dm-ana:s"
const COM = "!lagar:s"

afterEach(() => {
  vi.unstubAllGlobals()
  registerSystemNoticeHost(null)
  esquecerAvisosMostrados()
})

/** The marks: a direct conversation read up to 100; room "geral" of the community up to 50; room "outra" never. */
const marca = (canal: string, sala?: string): number => (canal === DM ? 100 : canal === COM && sala === "geral" ? 50 : 0)

const entrada = (id: string, kind: AppNotification["kind"], at: number, channel?: string, room?: string): AppNotification => ({
  id,
  kind,
  at,
  read: false,
  ...(channel ? { channel } : {}),
  ...(room ? { room } : {}),
})

describe("the bell (1.4.14)", () => {
  it("a direct message and a mention up to the conversation's or room's mark are read; later ones, other rooms and other kinds are not", () => {
    const lista = [
      entrada("dm:1", "dm-message", 90, DM),
      entrada("dm:2", "dm-message", 120, DM),
      entrada("m:1", "mention", 40, COM, "geral"),
      entrada("m:2", "mention", 40, COM, "outra"),
      entrada("m:3", "mention", 60, COM, "geral"),
      entrada("f", "friend-request", 10, DM),
    ]
    const lidas = marcarLidasPelasConversas(lista, marca)
    expect(lidas.filter((e) => e.read).map((e) => e.id)).toEqual(["dm:1", "m:1"])
  })

  it("nothing to change: the same list (no save, no render)", () => {
    const lista = [entrada("dm:2", "dm-message", 120, DM)]
    expect(marcarLidasPelasConversas(lista, marca)).toBe(lista)
  })
})

describe("system notices still shown (1.4.14)", () => {
  const aviso = (id: string, channel: string, at: number, room?: string): SystemNotice => ({
    id,
    title: "Orwell",
    body: "Nova mensagem",
    channel,
    at,
    countable: true,
    ...(room ? { room } : {}),
  })

  it("the desktop app: the host is told which notices to close, those of the read conversation or room up to its mark", () => {
    const close = vi.fn()
    registerSystemNoticeHost({ show: () => {}, close })
    showSystemNotice(aviso("dm:1", DM, 90), () => {})
    showSystemNotice(aviso("dm:2", DM, 120), () => {})
    showSystemNotice(aviso("m:1", COM, 40, "geral"), () => {})
    showSystemNotice(aviso("m:2", COM, 40, "outra"), () => {})
    expect(fecharAvisosLidos(marca)).toBe(2)
    expect(close).toHaveBeenCalledTimes(1)
    expect(close.mock.calls[0]![0]).toEqual(["dm:1", "m:1"])
    // Closed once: the next read does not close them again.
    expect(fecharAvisosLidos(marca)).toBe(0)
  })

  it("the browser: the page's own notices are closed", () => {
    const fechadas: string[] = []
    class NotificationFalsa {
      static permission = "granted"
      onclick: (() => void) | null = null
      constructor(readonly titulo: string, readonly opcoes: NotificationOptions) {}
      close(): void {
        fechadas.push(String(this.opcoes.body))
      }
    }
    vi.stubGlobal("Notification", NotificationFalsa)
    showSystemNotice({ ...aviso("dm:1", DM, 90), body: "lida" }, () => {})
    showSystemNotice({ ...aviso("dm:2", DM, 120), body: "por ler" }, () => {})
    expect(fecharAvisosLidos(marca)).toBe(1)
    expect(fechadas).toEqual(["lida"])
  })

  it("the installed web app (Service Worker): each notice has its own random tag, and the read ones are found by it and closed", async () => {
    class NotificationQueRebenta {
      static permission = "granted"
      constructor() {
        throw new TypeError("Illegal constructor")
      }
    }
    const mostradas: { tag?: string | undefined; body?: string | undefined; fechada: boolean }[] = []
    const registo = {
      active: {},
      showNotification: vi.fn(async (_titulo: string, opcoes: NotificationOptions) => {
        mostradas.push({ tag: opcoes.tag, body: opcoes.body, fechada: false })
      }),
      getNotifications: vi.fn(async ({ tag }: { tag?: string } = {}) =>
        mostradas.filter((m) => !m.fechada && (tag === undefined || m.tag === tag)).map((m) => ({ close: () => (m.fechada = true) })),
      ),
    }
    vi.stubGlobal("Notification", NotificationQueRebenta)
    vi.stubGlobal("navigator", { serviceWorker: { getRegistration: async () => registo, addEventListener: () => {} } })
    showSystemNotice({ ...aviso("dm:1", DM, 90), body: "lida" }, () => {})
    showSystemNotice({ ...aviso("dm:2", DM, 120), body: "por ler" }, () => {})
    await vi.waitFor(() => expect(mostradas).toHaveLength(2))
    // A tag on each, random: it says nothing about the conversation.
    expect(mostradas.every((m) => typeof m.tag === "string" && /^[0-9a-f]{32}$/.test(m.tag))).toBe(true)
    expect(new Set(mostradas.map((m) => m.tag)).size).toBe(2)
    expect(fecharAvisosLidos(marca)).toBe(1)
    await vi.waitFor(() => expect(mostradas.filter((m) => m.fechada).map((m) => m.body)).toEqual(["lida"]))
  })

  it("a notice without a conversation (a friend online, a new device) is never closed by a read mark", () => {
    const close = vi.fn()
    registerSystemNoticeHost({ show: () => {}, close })
    showSystemNotice({ id: "amigo", title: "Orwell", body: "x", countable: false }, () => {})
    expect(fecharAvisosLidos(() => Number.MAX_SAFE_INTEGER)).toBe(0)
    expect(close).not.toHaveBeenCalled()
  })
})
