import { existsSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { chromium, type Browser } from "playwright"
// @ts-expect-error: a plain script of the repository, without types.
import { NOME_DA_SAIDA, gerar } from "../../../../scripts/gerar-aurora-espacos.mjs"

/**
 * The Marketplace and Explore keep their spacing on Aurora (1.4.11).
 *
 * 1.3.19's reset, scoped (`:root[data-theme="aurora"] * { padding: 0; margin: 0 }`),
 * weighs more than a newer screen's class. Aurora is now applied from the
 * Marketplace, so that screen must look the same on Aurora as on Dark, space for
 * space. Measured in Chromium with today's full sheet.
 */
const AQUI = dirname(fileURLToPath(import.meta.url))
const ler = (nome: string): string => readFileSync(join(AQUI, nome), "utf8")
const folha = [...(ler("../styles.css") + ler("../styles-aurora.css")).matchAll(/@import "\.\/styles\/([A-Za-z.]+)\.css"/g)]
  .map((m) => (existsSync(join(AQUI, `${m[1]}.css`)) ? ler(`./${m[1]}.css`) : ""))
  .join("\n")

const HTML = `
  <main class="main marketplace-main com-coluna"><header class="topbar"><h1>Marketplace</h1></header>
    <div class="marketplace">
      <p class="marketplace-lead">Lead</p>
      <div class="marketplace-tabs" role="tablist"><button class="marketplace-tab" aria-selected="true">Temas</button><button class="marketplace-tab">Bots</button></div>
      <div class="marketplace-panel"><ul class="marketplace-grid">
        <li><button class="marketplace-tile"><span class="marketplace-tile-top"><span class="marketplace-tile-glyph">x</span><span class="marketplace-tile-badge">Oficial</span></span><span class="marketplace-tile-text"><span class="marketplace-tile-name">RSS</span><span class="marketplace-tile-what">Linha</span></span></button></li>
        <li><div class="marketplace-tile marketplace-tile-tema"><span class="marketplace-tile-top"><span class="marketplace-tile-glyph">x</span></span><span class="marketplace-tile-text"><span class="marketplace-tile-name">Aurora</span></span><button class="marketplace-tile-accao">Aplicar</button></div></li>
      </ul></div>
    </div>
  </main>
  <div class="explorar-procura"><input></div>
  <article class="explorar-cartao"><span class="explorar-inicial">A</span><h3>Nome</h3><p class="explorar-descricao">Texto</p><span class="explorar-membros">10</span></article>`

const MEDIDOS = [".marketplace", ".marketplace-tab", ".marketplace-tile", ".marketplace-tile-badge", ".marketplace-tile-tema", ".marketplace-tile-accao", ".marketplace-lead", ".explorar-procura", ".explorar-cartao", ".explorar-descricao"]

let browser: Browser
beforeAll(async () => {
  browser = await chromium.launch({ headless: true })
}, 60_000)
afterAll(async () => {
  await browser?.close()
})

async function espacos(tema: string, html = HTML, medidos = MEDIDOS, largura = 1280): Promise<Record<string, string>> {
  const ctx = await browser.newContext({ viewport: { width: largura, height: 800 } })
  try {
    const page = await ctx.newPage()
    await page.setContent(`<!doctype html><html data-theme="${tema}"><head><style>${folha}</style></head><body>${html}</body></html>`)
    return await page.evaluate((seletores) => {
      const saida: Record<string, string> = {}
      for (const s of seletores) {
        const el = document.querySelector(s)
        if (!el) throw new Error(`nothing matches ${s}`)
        const cs = getComputedStyle(el)
        // An auto side margin (the centred view switcher) resolves to the header's free room, which follows
        // the header's own skin; what must hold is that it is still centred.
        const centrado = parseFloat(cs.marginLeft) > 0 && Math.abs(parseFloat(cs.marginLeft) - parseFloat(cs.marginRight)) < 1
        saida[s] = `${cs.padding} | ${centrado ? `${cs.marginTop} centred ${cs.marginBottom}` : cs.margin}`
      }
      return saida
    }, medidos)
  } finally {
    await ctx.close()
  }
}

describe("the Marketplace and Explore on Aurora", () => {
  it("the generated sheet is up to date (node scripts/gerar-aurora-espacos.mjs)", () => {
    expect(existsSync(join(AQUI, NOME_DA_SAIDA))).toBe(true)
    expect(ler(NOME_DA_SAIDA)).toBe(gerar((nome: string) => ler(nome)))
  })

  it("every measured element has the same padding and margin on Aurora as on Dark", async () => {
    const [escuro, aurora] = [await espacos("escuro"), await espacos("aurora")]
    expect(escuro[".marketplace-tile"]).not.toMatch(/^0px \|/)
    expect(aurora).toEqual(escuro)
  }, 60_000)
})

/**
 * The feed on Aurora (1.4.13): the friends feed and a community feed room, in
 * Focus, Grid and List, with the header's view switcher, the composer, the
 * conversation beside the post and "Next in this room". Before 1.4.13 they had, on
 * Aurora, no inside space: text on the card edge, the switcher's labels on
 * the next icon. Markup as the components draw it (`screens/social/`).
 */
const SELETOR = `<div class="seletor-de-vista" role="radiogroup">${["Focus", "Grid", "List"]
  .map((n, i) => `<button type="button" role="radio" class="${i === 0 ? "on" : ""}"><svg width="16" height="16" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/></svg><span>${n}</span></button>`)
  .join("")}</div>`
const TOPO = (nome: string) =>
  `<header class="topbar feed-topo"><h1>${nome}</h1><span class="sealed">Feed room</span>${SELETOR}<button class="btn primary feed-nova">New post</button></header>`
const PUBLICACAO = (extra: string) =>
  `<article class="card post ${extra}"><header class="post-meta"><span class="post-who"><span class="author">Ana</span></span></header><h2 class="post-title">Titulo</h2><div class="post-caption">Legenda</div><div class="foco-accoes"><span class="foco-comentarios">0 comments</span></div></article>`
const FEED_HTML = `
  <main class="main sala-de-feed">${TOPO("Cenas Da Vida")}
    <div class="feed vista-foco">
      <section class="card composer-card compacto"><div class="editor-rico" contenteditable></div><div class="composer-actions"><span class="hint">Ctrl+Enter</span></div></section>
      <div class="feed-foco">
        <div class="foco-coluna">${PUBLICACAO("foco-publicacao")}
          <section class="proximas"><h2 class="proximas-titulo">Next in this room</h2><ul class="proximas-lista"><li><button class="proxima"><span class="proxima-mini"></span><span class="proxima-texto"><span class="proxima-quem">Ana</span><span class="proxima-inicio">Texto</span></span></button></li></ul></section>
        </div>
        <aside class="conversa-pub"><header class="conversa-cabecalho"><h2>Conversation about Ana's post</h2><p class="conversa-quem"><span>Who sees it</span></p></header>
          <div class="conversa-corpo"><p class="comments-empty">Nobody has commented yet</p>
            <ul class="conversa-lista"><li class="conversa-item"><div class="conversa-linha"><div class="conversa-coluna"><div class="conversa-balao"><span class="comment-who"><span class="comment-name">Rui</span></span><p class="comment-text">Ola</p></div><div class="conversa-accoes"><button class="conversa-responder">Reply</button></div></div></div>
              <ul class="conversa-respostas"><li class="conversa-item"><div class="conversa-linha"><div class="conversa-coluna"><div class="conversa-balao"><p class="comment-text">Resposta</p></div></div></div></li></ul></li></ul>
          </div>
          <form class="conversa-escrever"><p class="conversa-a-responder"><span>Replying to Rui</span></p><div class="conversa-escrever-linha"><textarea></textarea><button class="conversa-enviar">Send</button></div></form>
        </aside>
      </div>
    </div>
    <div class="feed vista-grelha"><div class="feed-grelha"><div class="grelha-filas" role="list"><div class="grelha-fila"><div class="ladrilho tipo-imagem" role="listitem"><div class="ladrilho-caixa"><span class="ladrilho-mais">+2</span></div><button class="ladrilho-abrir"><span class="ladrilho-legenda">Legenda</span></button><div class="ladrilho-rodape"><span class="ladrilho-comentarios">1 comment</span></div></div></div></div></div></div>
    <div class="feed vista-lista"><div class="janela-item">${PUBLICACAO("lista-publicacao")}</div></div>
  </main>`

/* The header itself (`.topbar`) keeps Aurora's own 1.3.19 skin, as on every other screen. */
const FEED_MEDIDOS = [
  ".seletor-de-vista",
  ".seletor-de-vista button",
  ".seletor-de-vista button.on",
  ".feed.vista-foco",
  ".feed-foco",
  ".foco-coluna",
  ".foco-publicacao",
  ".foco-accoes",
  ".proximas",
  ".proximas-titulo",
  ".proximas-lista",
  ".proxima",
  ".proxima-texto",
  ".conversa-pub",
  ".conversa-cabecalho",
  ".conversa-cabecalho h2",
  ".conversa-quem",
  ".conversa-corpo",
  ".conversa-corpo .comments-empty",
  ".conversa-lista",
  ".conversa-balao",
  ".conversa-accoes",
  ".conversa-respostas",
  ".conversa-escrever",
  ".conversa-a-responder",
  ".conversa-escrever-linha",
  ".feed-grelha",
  ".grelha-filas",
  ".ladrilho",
  ".ladrilho-abrir",
  ".ladrilho-legenda",
  ".ladrilho-rodape",
  ".ladrilho-mais",
  ".janela-item",
]

describe("the feed on Aurora (1.4.13)", () => {
  it("every measured element of the feed has the same padding and margin on Aurora as on Dark, at 1280 and 1500 px", async () => {
    for (const largura of [1280, 1500]) {
      const [escuro, aurora] = [await espacos("escuro", FEED_HTML, FEED_MEDIDOS, largura), await espacos("aurora", FEED_HTML, FEED_MEDIDOS, largura)]
      expect(escuro[".conversa-cabecalho"]).not.toMatch(/^0px \|/)
      expect(escuro[".seletor-de-vista button"]).not.toMatch(/^0px \|/)
      expect(aurora).toEqual(escuro)
    }
  }, 60_000)

  /** Aurora's `.card { max-width: 600px }` left the post narrow in Focus, far from the conversation. */
  it("the post, the conversation and \"Next in this room\" are as wide on Aurora as on Dark", async () => {
    for (const largura of [1280, 1500]) {
      const medir = async (tema: string): Promise<Record<string, number>> => {
        const ctx = await browser.newContext({ viewport: { width: largura, height: 800 } })
        try {
          const page = await ctx.newPage()
          await page.setContent(`<!doctype html><html data-theme="${tema}"><head><style>${folha}</style></head><body>${FEED_HTML}</body></html>`)
          return await page.evaluate(() =>
            Object.fromEntries(
              [".foco-publicacao", ".foco-coluna", ".conversa-pub", ".proximas", ".proxima"].map((s) => [s, Math.round((document.querySelector(s) as Element).getBoundingClientRect().width)]),
            ),
          )
        } finally {
          await ctx.close()
        }
      }
      const [escuro, aurora] = [await medir("escuro"), await medir("aurora")]
      expect(escuro[".foco-publicacao"]).toBe(escuro[".foco-coluna"])
      expect(aurora).toEqual(escuro)
    }
  }, 60_000)

  /** Each label sits clear of the next button's icon, and inside its own button. */
  async function sobreposicoes(tema: string, largura: number, larguraDoMain: string): Promise<string[]> {
    const ctx = await browser.newContext({ viewport: { width: largura, height: 800 } })
    try {
      const page = await ctx.newPage()
      const html = `<div style="display:flex"><nav style="flex:none;width:300px"></nav><main class="main sala-de-feed" style="width:${larguraDoMain}">${TOPO("Cenas Da Vida, a room with a rather long name")}</main></div>`
      await page.setContent(`<!doctype html><html data-theme="${tema}"><head><style>${folha}</style></head><body>${html}</body></html>`)
      return await page.evaluate(() => {
        const erros: string[] = []
        const botoes = [...document.querySelectorAll<HTMLElement>(".seletor-de-vista button")]
        const caixas = botoes.flatMap((b) => [...b.querySelectorAll<Element>("svg, span")].map((el) => ({ b, el, r: el.getBoundingClientRect() })))
        for (const [i, a] of caixas.entries()) {
          const rb = a.b.getBoundingClientRect()
          if (a.r.left < rb.left - 0.5 || a.r.right > rb.right + 0.5) erros.push(`${a.el.textContent || "icon"} leaves its button`)
          for (const c of caixas.slice(i + 1)) {
            if (a.r.left < c.r.right - 0.5 && c.r.left < a.r.right - 0.5 && a.r.top < c.r.bottom && c.r.top < a.r.bottom) erros.push(`${a.el.textContent || "icon"} overlaps ${c.el.textContent || "icon"}`)
          }
        }
        // Between two buttons, a label keeps a visible gap from the next icon.
        for (let i = 0; i + 1 < botoes.length; i++) {
          const rotulo = botoes[i]?.querySelector("span")?.getBoundingClientRect()
          const icone = botoes[i + 1]?.querySelector("svg")?.getBoundingClientRect()
          if (rotulo && icone && icone.left - rotulo.right < 8) erros.push(`${botoes[i]?.textContent} is ${Math.round(icone.left - rotulo.right)}px from the next icon`)
        }
        return erros
      })
    } finally {
      await ctx.close()
    }
  }

  it("the view switcher's labels never overlap, in every theme, at 1280 and 1500 px and in a narrow header", async () => {
    const erros: string[] = []
    for (const tema of ["escuro", "claro", "aurora"])
      for (const largura of [1280, 1500])
        for (const larguraDoMain of [`${largura - 300}px`, "620px"])
          for (const e of await sobreposicoes(tema, largura, larguraDoMain)) erros.push(`${tema} ${largura}/${larguraDoMain}: ${e}`)
    expect(erros).toEqual([])
  }, 60_000)
})
