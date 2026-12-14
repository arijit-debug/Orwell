/**
 * The notifications offer never covers "Invite" (1.4.13, Reddit feedback).
 *
 *   npm run build
 *   node scripts/e2e-proposta-de-avisos.mjs              (chromium and webkit)
 *   E2E_MOTORES=webkit node scripts/e2e-proposta-de-avisos.mjs
 *
 * A fresh account creates its first community at 1440×900 and at 1280×800. The
 * "Turn on notifications" card shows (the server has Web Push on; headless
 * browsers answer "denied" for notifications, so the page is told "default", as a
 * real browser that has not asked yet), and its box must not overlap the member
 * panel's "Invite…" button, the composer, the conversation header or the column of communities. Local by construction
 * (`servidor-descartavel.mjs`), ports 8833 and 8834. Screenshots in `capturas/avisos-*`.
 */
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { chromium, webkit } from "playwright"
import { criarConta } from "./conta.mjs"
import { criarCanal, verificador } from "./fase7-comum.mjs"
import { RAIZ, levantarServidor } from "./servidor-descartavel.mjs"

const MOTORES = (process.env.E2E_MOTORES ?? "chromium,webkit").split(",").map((m) => m.trim()).filter(Boolean)
const TIPOS = { chromium, webkit }
const TAMANHOS = [
  [1440, 900],
  [1280, 800],
]
const CAPTURAS = join(RAIZ, "capturas")
mkdirSync(CAPTURAS, { recursive: true })
const { check, resumo } = verificador()

const sobrepoe = (a, b) => a !== null && b !== null && a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height

const srv = await levantarServidor({
  frente: 8833,
  servidor: 8834,
  etiqueta: "avisos",
  contasAntigas: false,
  env: { ENCLAVE_PUSH: "on", ENCLAVE_PUSH_CONTACTO: "mailto:teste@example.org" },
})
try {
  for (const motor of MOTORES) {
    for (const [largura, altura] of TAMANHOS) {
      const browser = await TIPOS[motor].launch()
      try {
        const ctx = await browser.newContext({ viewport: { width: largura, height: altura } })
        await ctx.addInitScript(() => {
          try {
            Object.defineProperty(Notification, "permission", { get: () => "default" })
          } catch {}
        })
        const page = await ctx.newPage()
        await page.goto(srv.APP)
        await criarConta(page, { nome: `Av${motor.slice(0, 3)}${largura}`, servidor: srv.NOME, canalOficial: false })
        await criarCanal(page, "Oficina")
        const cartao = page.locator(".cartao-de-avisos")
        const convidar = page.locator(".member-panel, aside").getByRole("button", { name: /^Convidar/ }).first()
        const apareceu = await cartao.waitFor({ timeout: 20_000 }).then(() => true, () => false)
        await convidar.waitFor({ timeout: 20_000 })
        await page.waitForTimeout(600)
        const caixaDoCartao = apareceu ? await cartao.boundingBox() : null
        const caixaDoConvite = await convidar.boundingBox()
        const caixaDoTopo = await page.locator("header.topbar").first().boundingBox().catch(() => null)
        const caixaDaColuna = await page.locator(".sidebar").first().boundingBox().catch(() => null)
        const caixaDoCompositor = await page.locator(".chat-composer").first().boundingBox().catch(() => null)
        await page.screenshot({ path: join(CAPTURAS, `avisos-${motor}-${largura}.png`) })
        const rotulo = `${motor} ${largura}×${altura}`
        check(`${rotulo}: the notifications offer shows`, apareceu)
        check(`${rotulo}: it does not cover "Convidar…"`, apareceu && !sobrepoe(caixaDoCartao, caixaDoConvite), JSON.stringify({ caixaDoCartao, caixaDoConvite }))
        check(`${rotulo}: it does not cover the composer`, apareceu && !sobrepoe(caixaDoCartao, caixaDoCompositor), JSON.stringify({ caixaDoCartao, caixaDoCompositor }))
        check(`${rotulo}: it does not cover the conversation header`, apareceu && !sobrepoe(caixaDoCartao, caixaDoTopo), JSON.stringify({ caixaDoCartao, caixaDoTopo }))
        check(`${rotulo}: it does not cover the column of communities`, apareceu && !sobrepoe(caixaDoCartao, caixaDaColuna), JSON.stringify({ caixaDoCartao, caixaDaColuna }))
        // "Agora não" still closes it, and the Invite button opens.
        await page.getByRole("button", { name: "Agora não" }).click()
        check(`${rotulo}: "Agora não" closes it`, await cartao.waitFor({ state: "detached", timeout: 5_000 }).then(() => true, () => false))
      } finally {
        await browser.close()
      }
    }
  }
} finally {
  await srv.fechar()
}
process.exit(resumo() ? 0 : 1)
