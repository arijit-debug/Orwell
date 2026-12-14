import { mkdirSync, readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { renderToStaticMarkup } from "react-dom/server"
import { chromium, type Browser, type Page } from "playwright"
import { VAGAS } from "../../vagas/vagas.gen.js"
import { PaginaDeVagas } from "./Vagas.js"

/**
 * The "Join us" page in a real browser (1.4.13), with the app's real sheets:
 * the grid of cards on a wide screen and one column on a phone (390 px), no
 * sideways scroll, 44 px targets, the same spacing on Aurora as on Dark, and
 * the card entrance under reduced motion (slower, never off).
 *
 * jsdom has no layout, so this opens Chromium (Playwright), as
 * `Timeline.citacaoCara.test.tsx` does. Pictures for a report:
 * CAPTURAS=<folder> npx vitest run src/screens/chat/Vagas.navegador.test.tsx
 */

const aqui = (relativo: string): string => fileURLToPath(new URL(relativo, import.meta.url))
const ler = (relativo: string): string => readFileSync(aqui(relativo), "utf8")

/** A sheet entry point, its imports joined in order. */
function folhasDe(entrada: string): string {
  return [...ler(`../../${entrada}`).matchAll(/@import "\.\/styles\/([A-Za-z.]+)\.css"/g)]
    .map((m) => ler(`../../styles/${m[1]}.css`))
    .join("\n")
}

const TEMAS = ["escuro", "claro", "aurora"] as const
type Tema = (typeof TEMAS)[number]
const FOLHA: Record<Tema, string> = {
  escuro: folhasDe("styles.css"),
  claro: folhasDe("styles.css"),
  aurora: folhasDe("styles.css") + folhasDe("styles-aurora.css"),
}

/** The room as the app draws it: the header with the room's name, the page, the read-only line. */
const SALA = `<main class="main" style="height:100vh">
  <header class="topbar topbar-conversa"><span class="topbar-glifo" aria-hidden="true">#</span><h1>Join us</h1><span class="topbar-contexto"><span class="topbar-comunidade">Orwell</span></span></header>
  <section class="vagas" aria-label="Join us">${renderToStaticMarkup(<PaginaDeVagas vagas={VAGAS} />)}</section>
  <div class="chat-escrita-trancada"><span role="status">This room is read-only. It shows the volunteer roles. To apply, write to us by email.</span></div>
</main>`

let browser: Browser
beforeAll(async () => {
  browser = await chromium.launch({ headless: true })
}, 60_000)
afterAll(async () => {
  await browser?.close()
})

async function abrir(tema: Tema, largura: number, movimentoReduzido = false): Promise<Page> {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 844 }, reducedMotion: movimentoReduzido ? "reduce" : "no-preference" })
  const page = await ctx.newPage()
  await page.setContent(`<!doctype html><html lang="en" data-theme="${tema}"><head><meta name="viewport" content="width=device-width"><style>${FOLHA[tema]}</style></head><body style="margin:0">${SALA}</body></html>`)
  return page
}

type Medida = { colunas: number[]; transborda: boolean; alvos: string[]; cartoes: number }

async function medir(page: Page): Promise<Medida> {
  return page.evaluate(() => {
    const colunas = [...document.querySelectorAll<HTMLElement>(".vagas-grelha")].map((grelha) => {
      const esquerdas = new Set([...grelha.children].map((filho) => Math.round(filho.getBoundingClientRect().left)))
      return esquerdas.size
    })
    const vista = document.querySelector<HTMLElement>(".vagas")!
    const transborda = vista.scrollWidth > vista.clientWidth + 1 || document.documentElement.scrollWidth > window.innerWidth + 1
    const alvos = [...document.querySelectorAll<HTMLElement>(".vagas-candidatar, .vagas-candidatura a")]
      .map((a) => a.getBoundingClientRect())
      .filter((r) => r.width < 44 || r.height < 44)
      .map((r) => `${Math.round(r.width)}x${Math.round(r.height)}`)
    return { colunas, transborda, alvos, cartoes: document.querySelectorAll(".vagas-cartao").length }
  })
}

describe("the Join us page in a browser", () => {
  it.each(TEMAS.flatMap((tema) => ([1280, 390] as const).map((largura) => [tema, largura] as const)))(
    "%s at %ipx: the cards, no sideways scroll, 44 px targets",
    async (tema, largura) => {
      const page = await abrir(tema, largura)
      try {
        const medida = await medir(page)
        expect(medida.cartoes).toBe(13)
        expect(medida.transborda).toBe(false)
        expect(medida.alvos).toEqual([])
        if (largura === 390) expect(medida.colunas).toEqual([1, 1, 1])
        else for (const colunas of medida.colunas) expect(colunas).toBeGreaterThanOrEqual(2)

        if (process.env.CAPTURAS) {
          mkdirSync(process.env.CAPTURAS, { recursive: true })
          // What the room shows on opening, and the whole page.
          await page.screenshot({ path: `${process.env.CAPTURAS}/vagas-${tema}-${largura}.png`, animations: "disabled" })
          await page.addStyleTag({ content: "html,body,.main{height:auto!important;max-height:none!important;overflow:visible!important}.vagas{overflow:visible!important}" })
          await page.screenshot({ path: `${process.env.CAPTURAS}/vagas-${tema}-${largura}-inteira.png`, fullPage: true, animations: "disabled" })
        }
      } finally {
        await page.context().close()
      }
    },
    30_000,
  )

  it("Aurora keeps Dark's spacing", async () => {
    const espacos = async (tema: Tema): Promise<string[]> => {
      const page = await abrir(tema, 1280)
      try {
        return await page.evaluate(() =>
          [".vagas-pagina", ".vagas-heroi", ".vagas-heroi p", ".vagas-nivel", ".vagas-grelha", ".vagas-cartao", ".vagas-tu", ".vagas-candidatar", ".vagas-candidatura", ".vagas-candidatura ul", ".vagas-nota"].map((s) => {
            const cs = getComputedStyle(document.querySelector(s)!)
            return `${s}: ${cs.padding} | ${cs.margin} | ${cs.gap}`
          }),
        )
      } finally {
        await page.context().close()
      }
    }
    const [escuro, aurora] = [await espacos("escuro"), await espacos("aurora")]
    expect(escuro.find((linha) => linha.startsWith(".vagas-cartao:"))).not.toMatch(/: 0px \|/)
    expect(aurora).toEqual(escuro)
  }, 30_000)

  it("reduced motion: the cards still come in, slower, without the rise", async () => {
    const duracao = async (reduzido: boolean): Promise<[number, string]> => {
      const page = await abrir("escuro", 1280, reduzido)
      try {
        return await page.evaluate(() => {
          const cs = getComputedStyle(document.querySelector(".vagas-cartao")!)
          return [parseFloat(cs.animationDuration) * (cs.animationDuration.endsWith("ms") ? 1 : 1000), cs.animationName]
        })
      } finally {
        await page.context().close()
      }
    }
    const [normal, nomeNormal] = await duracao(false)
    const [reduzido, nomeReduzido] = await duracao(true)
    expect(nomeNormal).toBe("vagas-entrada")
    expect(nomeReduzido).toBe("vagas-entrada-suave")
    expect(reduzido).toBeGreaterThan(normal)
  }, 30_000)
})
