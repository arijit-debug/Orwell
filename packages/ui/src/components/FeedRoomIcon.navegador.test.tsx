import { mkdirSync, readFileSync } from "node:fs"
import { join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { chromium, type Browser, type Page } from "playwright"
import type { EnclaveBridge, ChannelRoom, Profile } from "../bridge.js"
import { BridgeContext } from "../App.js"
import { ToastContext } from "./Toast.js"
import { ConfirmarProvider } from "../hooks/useConfirmar.js"
import { ChannelSidebar } from "../screens/chat/ChannelSidebar.js"
import { NewRoom } from "../screens/overlays/NewRoom.js"
import { SalaDeFeed } from "../screens/social/SalaDeFeed.js"
import { strings } from "../strings.js"

/**
 * The feed room glyph in a real Chromium, with the app's own sheets, in the
 * three themes, at 1280 and 390: the room list, the feed room header and the
 * New room picker. Each glyph sits at the size of its siblings and on the
 * line of its name, and nothing spills sideways.
 *
 * `CAPTURAS_DIR=/some/dir` also writes one screenshot per case there.
 */

const aqui = (relativo: string): string => fileURLToPath(new URL(relativo, import.meta.url))
const ler = (relativo: string): string => readFileSync(aqui(relativo), "utf8")
function folhasDe(entrada: string): string {
  return [...ler(`../${entrada}`).matchAll(/@import "\.\/styles\/([A-Za-z.]+)\.css"/g)].map((m) => ler(`../styles/${m[1]}.css`)).join("\n")
}

const TEMAS = ["escuro", "claro", "aurora"] as const
type Tema = (typeof TEMAS)[number]
const FOLHA: Record<Tema, string> = {
  escuro: folhasDe("styles.css"),
  claro: folhasDe("styles.css"),
  aurora: folhasDe("styles.css") + folhasDe("styles-aurora.css"),
}

const noop = (): void => {}
const sala = (over: Partial<ChannelRoom> & { room: string; name: string }): ChannelRoom => ({ category: "", kind: "text", position: 0, ...over })

function barra(telemovel: boolean): string {
  return renderToStaticMarkup(
    <ToastContext.Provider value={noop}>
      <ChannelSidebar
        view="chat"
        rooms={["!lagar:s"]}
        labelFor={() => "O Lagar"}
        active="!lagar:s"
        callChannel={null}
        ringing={new Map()}
        unreads={new Map()}
        profile={{ displayName: "Vera", donations: [] } as unknown as Profile}
        address="@vera:s"
        connection="online"
        open={telemovel}
        onClose={noop}
        onSelectChannel={noop}
        onChannelMenu={noop}
        onCompose={noop}
        onEditProfile={noop}
        onPrompt={noop}
        onSaveStatus={noop}
        roomGroups={[
          {
            category: "",
            rooms: [
              sala({ room: "", name: "geral", position: -1 }),
              sala({ room: "f1", name: "photos", layout: "feed", position: 1 }),
              sala({ room: "p1", name: "polls", layout: "polls", position: 2 }),
              sala({ room: "t1", name: "support", layout: "tickets", position: 3 }),
              sala({ room: "v1", name: "Lounge", kind: "voice", position: 4 }),
            ],
          },
        ]}
        activeRoom="f1"
        onSelectRoom={noop}
      />
    </ToastContext.Provider>,
  )
}

const ponte = { social: {}, channels: {} } as unknown as EnclaveBridge
const topoDoFeed = renderToStaticMarkup(
  <BridgeContext.Provider value={ponte}>
    <ToastContext.Provider value={noop}>
      <ConfirmarProvider>
        <SalaDeFeed channel="!lagar:s" room="f1" nome="photos" messages={[]} me="@vera:s" nameFor={(s) => s} directory={new Map()} pode={() => false} podePublicar />
      </ConfirmarProvider>
    </ToastContext.Provider>
  </BridgeContext.Provider>,
)
const novaSala = renderToStaticMarkup(<NewRoom onSubmit={async () => {}} onCancel={noop} />)

let browser: Browser
beforeAll(async () => {
  browser = await chromium.launch({ headless: true })
}, 60_000)
afterAll(async () => {
  await browser?.close()
})

async function abrir(tema: Tema, largura: number, corpo: string, nome: string): Promise<{ page: Page; fechar: () => Promise<void> }> {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 844 }, reducedMotion: "reduce" })
  const page = await ctx.newPage()
  await page.setContent(
    `<!doctype html><html lang="en" data-theme="${tema}"><head><meta name="viewport" content="width=device-width"><style>${FOLHA[tema]}</style></head><body style="margin:0">${corpo}</body></html>`,
  )
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  if (process.env.CAPTURAS_DIR) {
    mkdirSync(process.env.CAPTURAS_DIR, { recursive: true })
    await page.screenshot({ path: join(process.env.CAPTURAS_DIR, `${nome}-${largura}-${tema}.png`) })
  }
  return { page, fechar: () => ctx.close() }
}

const casos = TEMAS.flatMap((tema) => [1280, 390].map((largura) => [tema, largura] as const))

describe("the feed room glyph, measured", () => {
  it.each(casos)("%s at %i: the room list and the feed room header", async (tema, largura) => {
    const telemovel = largura < 600
    const concha = (dentro: string): string => `<div class="app${telemovel ? " telemovel" : ""}"><nav class="rail"></nav>${dentro}</div>`
    // On the phone the list and the room are two screens, so two pages; on a wide screen, one.
    const paginas = telemovel
      ? [
          { corpo: concha(barra(true)), nome: "lista" },
          { corpo: concha(topoDoFeed), nome: "topo" },
        ]
      : [{ corpo: concha(barra(false) + topoDoFeed), nome: "lista-e-topo" }]
    const medidas: Record<string, unknown>[] = []
    for (const { corpo, nome } of paginas) {
      const { page, fechar } = await abrir(tema, largura, corpo, nome)
      try {
        medidas.push(
          await page.evaluate((pagina) => {
            const caixa = (el: Element | null | undefined) => {
              const r = (el as Element).getBoundingClientRect()
              return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height }
            }
            const medirLinha = (nome: string) => {
              const l = [...document.querySelectorAll(".room-row")].find((r) => r.querySelector(".room-name")?.textContent === nome) as HTMLElement
              const svg = l.querySelector(".room-glyph svg")
              return { svg: caixa(svg), nome: caixa(l.querySelector(".room-name")), rects: svg?.querySelectorAll("rect").length ?? 0 }
            }
            const topo = document.querySelector(".feed-topo")
            return {
              ...(document.querySelector(".room-row") ? { feed: medirLinha("photos"), texto: medirLinha("geral") } : {}),
              ...(topo ? { topoSvg: caixa(topo.querySelector(".topbar-glifo svg")), topoH1: caixa(topo.querySelector("h1")) } : {}),
              [`transborda-${pagina}`]: document.documentElement.scrollWidth > document.documentElement.clientWidth,
            }
          }, nome),
        )
      } finally {
        await fechar()
      }
    }
    type Caixa = { left: number; right: number; top: number; bottom: number; width: number }
    const m = Object.assign({}, ...medidas) as {
      feed: { svg: Caixa; nome: Caixa; rects: number }
      texto: { svg: Caixa; nome: Caixa; rects: number }
      topoSvg: Caixa
      topoH1: Caixa
    } & Record<string, unknown>
    {
      for (const { nome } of paginas) expect(m[`transborda-${nome}`]).toBe(false)
      expect(m.feed.rects).toBe(4)
      expect(m.feed.svg.width).toBe(14)
      expect(m.feed.svg.width).toBe(m.texto.svg.width)
      expect(m.feed.svg.left).toBe(m.texto.svg.left)
      // The name starts where a text room's name starts: the glyph keeps the column.
      expect(m.feed.nome.left).toBe(m.texto.nome.left)
      // The glyph sits on the name's line.
      const meio = (c: { top: number; bottom: number }): number => (c.top + c.bottom) / 2
      expect(Math.abs(meio(m.feed.svg) - meio(m.feed.nome))).toBeLessThanOrEqual(2)
      // The header: the glyph before the name, on its line.
      expect(m.topoSvg.width).toBe(20)
      expect(m.topoSvg.right).toBeLessThanOrEqual(m.topoH1.left)
      expect(Math.abs(meio(m.topoSvg) - meio(m.topoH1))).toBeLessThanOrEqual(3)
    }
  }, 60_000)

  it.each(casos)("%s at %i: the New room picker", async (tema, largura) => {
    const { page, fechar } = await abrir(tema, largura, novaSala, "nova-sala")
    try {
      const m = await page.evaluate(() =>
        [...document.querySelectorAll(".kind-choice button")].map((b) => {
          const svg = (b.querySelector("svg") as Element).getBoundingClientRect()
          const botao = b.getBoundingClientRect()
          return {
            nome: b.getAttribute("aria-label"),
            svgMeio: (svg.top + svg.bottom) / 2,
            botaoMeio: (botao.top + botao.bottom) / 2,
            dentro: svg.left >= botao.left && svg.right <= botao.right,
            altura: botao.height,
          }
        }),
      )
      const n = strings.newRoom
      expect(m.map((b) => b.nome)).toEqual([n.kindText, n.kindVoice, n.kindTickets, n.kindPolls, n.kindFeed])
      for (const b of m) {
        expect(b.dentro).toBe(true)
        expect(Math.abs(b.svgMeio - b.botaoMeio)).toBeLessThanOrEqual(1.5)
      }
      // The chosen button (primary) is as tall as the others (ghost).
      expect(new Set(m.map((b) => Math.round(b.altura))).size).toBe(1)
      expect(await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth)).toBe(false)
    } finally {
      await fechar()
    }
  }, 60_000)
})
