// @vitest-environment node
import { mkdirSync, readFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { build } from "esbuild"
import { chromium, type Browser, type Page } from "playwright"
import { afterAll, beforeAll, describe, expect, it } from "vitest"
import { ALTURAS_DA_LINHA } from "./alturasDaLinha.js"

/**
 * The state on its own line (1.4.16, F15), measured in a real Chromium.
 *
 * Four people: role and a long state, role only, a short state only, nothing.
 * What is measured, for each text size (F12) at 1x, 1.25x and 1.5x:
 *  - a row's natural height fits the windowed list's fixed height for that size
 *    (`ALTURAS_DA_LINHA`): two lines in `duas`, three in `tres`;
 *  - the lines are in order: name, role, state;
 *  - the long state loops, the short one stays still;
 *  - with reduced motion the loop still runs, slower;
 *  - under the pointer, and with keyboard focus, the loop pauses.
 * At 320 px and 1280 px, dark and light. `CAPTURAS_DIR=/some/dir` writes one
 * screenshot per case.
 */

const AQUI = dirname(fileURLToPath(import.meta.url))
const ESTILOS = join(AQUI, "../..")
const ler = (nome: string): string => readFileSync(join(ESTILOS, nome), "utf8")
const importadas = (nome: string): string =>
  [...ler(nome).matchAll(/@import "\.\/styles\/([A-Za-z.]+)\.css"/g)].map((m) => ler(`styles/${m[1]}.css`)).join("\n")
const folha = importadas("styles.css")

const ENTRADA = `
import { createRoot } from "react-dom/client"
import { MemberPanel } from "./MemberPanel.js"
const pessoas = ["@ana:s", "@rui:s", "@eva:s", "@ivo:s"]
const nomes = { "@ana:s": "Ana", "@rui:s": "Rui", "@eva:s": "Eva", "@ivo:s": "Ivo" }
const estados = { "@ana:s": "A pintar o montado ao fim da tarde, devagar, com tempo", "@eva:s": "aqui" }
const directory = new Map(pessoas.map((p) => [p, { displayName: nomes[p], donations: [], ...(estados[p] ? { statusText: estados[p] } : {}) }]))
window.montar = () => {
  createRoot(document.querySelector("#coluna")).render(
    <MemberPanel
      channel="!c:s"
      open
      members={pessoas}
      state="ready"
      onRetry={() => {}}
      me={null}
      directory={directory}
      nameFor={(m) => nomes[m] ?? m}
      onInvite={() => {}}
      onUserMenu={() => {}}
      onOpenProfile={() => {}}
      presenceFor={() => "active"}
      roleFor={(m) => (m === "@ana:s" || m === "@rui:s" ? { label: "Moderação", tint: "#6ee7a8" } : null)}
    />,
  )
}
`

let codigo = ""
let browser: Browser
beforeAll(async () => {
  const saida = await build({
    stdin: { contents: ENTRADA, resolveDir: AQUI, loader: "tsx", sourcefile: "entrada.tsx" },
    bundle: true,
    write: false,
    format: "iife",
    jsx: "automatic",
    define: { "process.env.NODE_ENV": '"production"' },
    logLevel: "silent",
    plugins: [
      {
        name: "sem-recursos-do-vite",
        setup(construcao) {
          construcao.onResolve({ filter: /\?(url|worker|raw)$/ }, (pedido) => ({ path: pedido.path, namespace: "vazio" }))
          construcao.onLoad({ filter: /.*/, namespace: "vazio" }, () => ({ contents: "export default ''", loader: "js" }))
        },
      },
    ],
  })
  codigo = saida.outputFiles[0]!.text
  browser = await chromium.launch({ headless: true })
}, 120_000)
afterAll(async () => {
  await browser?.close()
})

type Tema = "escuro" | "claro"

async function abrir(opcoes: { largura: number; escala: number; tema: Tema; texto: number; reduzido?: boolean }): Promise<{ page: Page; fechar: () => Promise<void> }> {
  const ctx = await browser.newContext({
    viewport: { width: opcoes.largura, height: 700 },
    deviceScaleFactor: opcoes.escala,
    reducedMotion: opcoes.reduzido ? "reduce" : "no-preference",
  })
  const page = await ctx.newPage()
  const erros: string[] = []
  page.on("pageerror", (erro) => erros.push(String(erro)))
  const telemovel = opcoes.largura < 600
  const html = `<!doctype html><html data-texto="${opcoes.texto}"${opcoes.tema === "claro" ? ' data-theme="claro"' : ""}><head><meta name="viewport" content="width=device-width"><style>${folha}</style></head><body style="margin:0"><div class="app${telemovel ? " telemovel" : ""}"><nav class="rail"></nav><aside class="sidebar"></aside><main class="main with-members"><div class="timeline"></div><div id="coluna" style="display:contents"></div></main></div></body></html>`
  await page.route("http://coluna.test/", (rota) => rota.fulfill({ contentType: "text/html", body: html }))
  await page.goto("http://coluna.test/")
  await page.addScriptTag({ content: codigo })
  await page.evaluate(() => (window as unknown as { montar: () => void }).montar())
  await page.waitForSelector(".member-row", { timeout: 5000 }).catch(() => {
    throw new Error(`the panel did not mount: ${erros.join(" | ") || "no page error"}`)
  })
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))))
  return { page, fechar: () => ctx.close() }
}

/** Each row: its natural height, its lines' text, and the state tape's animation. */
const medir = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".member-list li:has(> .member-row)")].map((li) => {
      const linhas = [...li.querySelectorAll(".member-labels > *")].map(
        (linha) => (linha.querySelector(".andante-fita > span:first-child") ?? linha).textContent ?? "",
      )
      const fita = li.querySelector(".member-estado-linha .andante-fita")
      const animacao = fita?.getAnimations()[0]
      return {
        altura: li.getBoundingClientRect().height,
        linhas,
        anda: animacao !== undefined,
        estadoDaAnimacao: animacao?.playState ?? null,
        duracao: animacao ? Number(animacao.effect?.getTiming().duration) : 0,
      }
    }),
  )

const CASOS = [0, 1, 2, 3].flatMap((texto) =>
  [1, 1.25, 1.5].flatMap((escala) =>
    ([320, 1280] as const).flatMap((largura) => (["escuro", "claro"] as const).map((tema) => ({ texto, escala, largura, tema }))),
  ),
)

describe("the state on its own line, measured", () => {
  it.each(CASOS)("text $texto, $escala x, $largura px, $tema: rows fit, lines in order, only the long state loops", async (caso) => {
    const { page, fechar } = await abrir(caso)
    try {
      if (process.env.CAPTURAS_DIR) {
        mkdirSync(process.env.CAPTURAS_DIR, { recursive: true })
        await page.locator("aside.members").screenshot({
          path: join(process.env.CAPTURAS_DIR, `estado-texto${caso.texto}-${caso.escala}x-${caso.largura}-${caso.tema}.png`),
        })
      }
      const linhas = await medir(page)
      const de = (nome: string) => linhas.find((linha) => linha.linhas[0] === nome)
      const [ana, rui, eva, ivo] = [de("Ana"), de("Rui"), de("Eva"), de("Ivo")]
      const alturas = ALTURAS_DA_LINHA[caso.texto as 0 | 1 | 2 | 3]
      expect(ana!.linhas).toEqual(["Ana", "Moderação", "A pintar o montado ao fim da tarde, devagar, com tempo"])
      expect(rui!.linhas).toEqual(["Rui", "Moderação"])
      expect(eva!.linhas).toEqual(["Eva", "aqui"])
      expect(ivo!.linhas).toEqual(["Ivo"])
      // The windowed list pins these heights: a natural row must fit, or it is cut.
      expect(ana!.altura).toBeLessThanOrEqual(alturas.tres)
      for (const linha of [rui!, eva!, ivo!]) expect(linha.altura).toBeLessThanOrEqual(alturas.duas)
      expect(ana!.anda).toBe(true)
      expect(ana!.estadoDaAnimacao).toBe("running")
      expect(eva!.anda).toBe(false)
    } finally {
      await fechar()
    }
  }, 60_000)

  it("with reduced motion the long state still loops, slower", async () => {
    const normal = await abrir({ largura: 1280, escala: 1, tema: "escuro", texto: 1 })
    const reduzido = await abrir({ largura: 1280, escala: 1, tema: "escuro", texto: 1, reduzido: true })
    try {
      const a = (await medir(normal.page)).find((linha) => linha.linhas[0] === "Ana")
      const b = (await medir(reduzido.page)).find((linha) => linha.linhas[0] === "Ana")
      expect(b!.anda).toBe(true)
      expect(b!.estadoDaAnimacao).toBe("running")
      expect(b!.duracao).toBeGreaterThan(a!.duracao)
    } finally {
      await normal.fechar()
      await reduzido.fechar()
    }
  }, 60_000)

  it.each([false, true])("the loop pauses under the pointer and with keyboard focus (reduced motion: %s)", async (reduzido) => {
    const { page, fechar } = await abrir({ largura: 1280, escala: 1, tema: "escuro", texto: 1, reduzido })
    try {
      const linha = page.locator(".member-list li:has(> .member-row)", { hasText: "Ana" }).first()
      const daAna = async () => (await medir(page)).find((l) => l.linhas[0] === "Ana")!.estadoDaAnimacao
      await linha.hover()
      expect(await daAna()).toBe("paused")
      await page.mouse.move(0, 0)
      expect(await daAna()).toBe("running")
      await linha.locator(".member-row").focus()
      expect(await daAna()).toBe("paused")
    } finally {
      await fechar()
    }
  }, 60_000)
})
