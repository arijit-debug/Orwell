/**
 * The community selected when the app opens (1.4.14), in real browsers.
 *
 *   npm run build
 *   node scripts/e2e-arranque-oficial.mjs                 (chromium; E2E_MOTORES=chromium,webkit for both)
 *
 * The rule: the FIRST community in the rail order is the selected one. The official community
 * (the server's public room) comes with `hello.ok`, after the communities the vault restores.
 * Here the server's frames are held for `ATRASO_MS` from `hello.ok` on (`routeWebSocket`), so
 * the official community is always late, as on a slow connection. A member who has another
 * community ("Lagar"):
 *  1. login (the gate asks the phrase): Orwell is selected, and nothing was selected before it;
 *  2. a reload with the session remembered: the same;
 *  3. the phone (390 px): the rail marks Orwell, and nothing before it;
 *  4. "Para cima" on Lagar (the person's own order) and a reload RIGHT AFTER (1.4.14: the
 *     device keeps the order at once; before, the account stored it seconds later and a quick
 *     reload lost it): the rail keeps Lagar first, and Lagar is selected, never Orwell.
 * (The layout is drawn when the opening screen lifts, so the moment of a selection is not
 * measurable from the page; "no wait" for case 4 is proved in `App.escolhaDeArranque.test.tsx`.)
 *  5. (1.4.14) After opening Orwell and going to the Marketplace (or Explore on the phone),
 *     "Comunidades" selects the first in the order (Lagar), on the computer and at 390 px.
 * Each step records every community that was ever selected (a jump is two). Local by
 * construction (`servidor-descartavel.mjs`), ports 8861 and 8862.
 */
import { join } from "node:path"
import { chromium, webkit } from "playwright"
import { FRASE } from "./ambiente.mjs"
import { criarConta, passarOFicheiroDaConta } from "./conta.mjs"
import { criarCanal, verificador } from "./fase7-comum.mjs"
import { voltarALista } from "./separadores.mjs"
import { RAIZ, levantarServidor } from "./servidor-descartavel.mjs"

const MOTORES = (process.env.E2E_MOTORES ?? "chromium").split(",").map((m) => m.trim()).filter(Boolean)
const TIPOS = { chromium, webkit }
const ATRASO_MS = 2_000
const OFICIAL = "Orwell"
const OUTRA = "Lagar"
const { check, resumo } = verificador()

/**
 * Every community that was ever the selected one, from the first frame: the computer's current
 * sidebar row, or the phone rail's active face. Also the communities the first drawn list had.
 */
const VIGIA = `(() => {
  window.__seleccoes = []
  window.__primeiraSeleccaoEm = 0
  window.__primeiraLista = null
  const ler = () => {
    const linha = document.querySelector(".sidebar .channel-row.current .channel-name")
    if (linha && !document.querySelector(".app.telemovel")) return linha.textContent
    const face = document.querySelector(".carril-comunidades .carril-comunidade.active")
    return face ? face.getAttribute("aria-label") : null
  }
  const notar = () => {
    if (window.__primeiraLista === null) {
      const nomes = [...document.querySelectorAll(".sidebar .channel-row .channel-name, .carril-comunidades .carril-comunidade:not(.carril-nova)")].map((el) => el.textContent || el.getAttribute("aria-label"))
      if (nomes.length > 0) window.__primeiraLista = nomes
    }
    const agora = ler()
    const s = window.__seleccoes
    if (agora && s.length === 0) window.__primeiraSeleccaoEm = Date.now()
    if (agora && s[s.length - 1] !== agora) s.push(agora)
  }
  new MutationObserver(notar).observe(document, { subtree: true, childList: true, attributes: true, attributeFilter: ["class", "aria-current"] })
})()`

/** The server's frames from `hello.ok` on wait `ATRASO_MS`, in order, while `atrasar.ligado`. */
async function atrasarOHello(ctx, atrasar) {
  await ctx.routeWebSocket(/\/_enclave\/gateway/, (ws) => {
    const servidor = ws.connectToServer()
    ws.onMessage((m) => servidor.send(m))
    let soltarEm = 0
    let fila = Promise.resolve()
    servidor.onMessage((m) => {
      if (atrasar.ligado && soltarEm === 0) {
        try {
          if (JSON.parse(String(m)).t === "hello.ok") {
            soltarEm = Date.now() + ATRASO_MS
            atrasar.vezes += 1
            atrasar.soltarEm = soltarEm
          }
        } catch {
          // Not JSON: passes in order.
        }
      }
      const espera = Math.max(0, soltarEm - Date.now())
      fila = fila.then(() => (espera > 0 ? new Promise((r) => setTimeout(r, espera)) : undefined)).then(() => ws.send(m))
    })
  })
}

async function seleccoes(page) {
  return page.evaluate(() => ({ seleccoes: window.__seleccoes ?? [], primeiraLista: window.__primeiraLista, em: window.__primeiraSeleccaoEm }))
}

/** After a reload: the gate's phrase when it asks (a login), or the app by itself (a remembered session). */
async function entrar(page, { memorizar }) {
  const frase = page.locator('.gate-card input[type="password"]')
  const app = page.locator(".sidebar .channel-row, .carril-comunidades").first()
  await frase.or(app).first().waitFor({ timeout: 60_000 })
  if (!(await frase.count())) return "sessao"
  await frase.fill(FRASE)
  const caixa = page.locator('input[name="memorizar"]')
  if (await caixa.count()) await caixa.setChecked(memorizar)
  await frase.press("Enter")
  return "frase"
}

/** Wait until something is selected, then a little more: a later jump would show. */
async function seleccionadaDepois(page) {
  await page.waitForFunction(() => (window.__seleccoes ?? []).length > 0, null, { timeout: 30_000 }).catch(() => {})
  await page.waitForTimeout(ATRASO_MS + 2_000)
  return seleccoes(page)
}

const srv = await levantarServidor({ frente: 8861, servidor: 8862, etiqueta: "arranque-oficial", contasAntigas: false, env: { ENCLAVE_SALA_PUBLICA: "on", ENCLAVE_EXPLORAR: "on" } })
try {
  for (const motor of MOTORES) {
    const browser = await TIPOS[motor].launch()
    try {
      const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, locale: "pt-PT" })
      const atrasar = { ligado: false, vezes: 0, soltarEm: 0 }
      await atrasarOHello(ctx, atrasar)
      await ctx.addInitScript(VIGIA)
      let page = await ctx.newPage()
      const erros = []
      page.on("pageerror", (e) => erros.push(String(e?.message ?? e)))
      await page.goto(srv.APP)
      await criarConta(page, { nome: `Arr${motor.slice(0, 3)}`, servidor: srv.NOME, canalOficial: true, ficheiro: false })
      await passarOFicheiroDaConta(page, { guardar: false })
      await page.locator(".sidebar .channel-row .channel-name", { hasText: OFICIAL }).first().waitFor({ timeout: 60_000 })
      await criarCanal(page, OUTRA)
      await page.locator(".sidebar .channel-row .channel-name", { hasText: OUTRA }).first().waitFor({ timeout: 30_000 })
      await page.waitForTimeout(1_500)
      // 1. Login: a new tab (the tab's key is gone), the gate asks the phrase; the official community is late.
      atrasar.ligado = true
      const pagina = await ctx.newPage()
      pagina.on("pageerror", (e) => erros.push(String(e?.message ?? e)))
      await page.close()
      page = pagina
      await page.goto(srv.APP)
      const modo1 = await entrar(page, { memorizar: true })
      const r1 = await seleccionadaDepois(page)
      check(`${motor} (${modo1 === "frase" ? "login" : "reload"}): the official community is selected, nothing before it`, JSON.stringify(r1.seleccoes) === JSON.stringify([OFICIAL]), JSON.stringify(r1))

      // 2. A reload with the session remembered.
      await page.reload({ waitUntil: "domcontentloaded" })
      const modo2 = await entrar(page, { memorizar: true })
      const r2 = await seleccionadaDepois(page)
      check(`${motor} (${modo2 === "sessao" ? "reload, session remembered" : "login again"}): the official community is selected, nothing before it`, JSON.stringify(r2.seleccoes) === JSON.stringify([OFICIAL]), JSON.stringify(r2))
      await page.screenshot({ path: join(RAIZ, "capturas", `arranque-oficial-${motor}-1366.png`) })

      // 3. The phone.
      await page.setViewportSize({ width: 390, height: 844 })
      await page.reload({ waitUntil: "domcontentloaded" })
      await entrar(page, { memorizar: true })
      const r3 = await seleccionadaDepois(page)
      check(`${motor} 390px: the rail marks the official community, nothing before it`, JSON.stringify(r3.seleccoes) === JSON.stringify([OFICIAL]), JSON.stringify(r3))
      await page.screenshot({ path: join(RAIZ, "capturas", `arranque-oficial-${motor}-390.png`) })

      // 4. The person moves Lagar to first: it is selected, at once.
      await page.setViewportSize({ width: 1366, height: 860 })
      atrasar.ligado = false
      await page.reload({ waitUntil: "domcontentloaded" })
      await entrar(page, { memorizar: true })
      const linha = page.locator(".sidebar .channel-row", { has: page.locator(".channel-name", { hasText: OUTRA }) }).first()
      await linha.waitFor({ timeout: 30_000 })
      await linha.click({ button: "right" })
      await page.getByRole("menuitem", { name: "Para cima" }).click()
      await page.waitForFunction((nome) => document.querySelector(".sidebar .channel-row .channel-name")?.textContent === nome, OUTRA, { timeout: 15_000 })
      // Right after the move: well before the account writes its vault.
      await page.waitForTimeout(200)
      atrasar.ligado = true
      await page.reload({ waitUntil: "domcontentloaded" })
      await entrar(page, { memorizar: true })
      const r4 = await seleccionadaDepois(page)
      const carril4 = await page.locator(".sidebar .channel-row .channel-name").allTextContents()
      check(`${motor}: a reload right after "Para cima" keeps the order (Lagar first)`, carril4[0] === OUTRA, JSON.stringify(carril4))
      check(`${motor}: the person's own first (Lagar) is selected, nothing before it`, JSON.stringify(r4.seleccoes) === JSON.stringify([OUTRA]), JSON.stringify(r4))
      // 5. "Communities" opens the first (1.4.14): open Orwell, go to the Marketplace, tap Communities.
      const atual = () => page.locator(".sidebar .channel-row.current .channel-name").first().textContent().catch(() => null)
      await page.locator(".sidebar .channel-row", { has: page.locator(".channel-name", { hasText: OFICIAL }) }).first().locator("button.channel").click()
      await page.waitForFunction((nome) => document.querySelector(".sidebar .channel-row.current .channel-name")?.textContent === nome, OFICIAL, { timeout: 15_000 }).catch(() => {})
      await page.locator('.rail-btn[aria-label="Marketplace"]').click()
      await page.locator('.rail-btn[aria-label="Comunidades"]').click()
      await page.waitForFunction((nome) => document.querySelector(".sidebar .channel-row.current .channel-name")?.textContent === nome, OUTRA, { timeout: 10_000 }).catch(() => {})
      check(`${motor}: "Comunidades" on the rail selects the first in the order (Lagar), not the last opened (Orwell)`, (await atual()) === OUTRA, String(await atual()))
      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(600)
      const activa = () => page.locator(".carril-comunidades .carril-comunidade.active").first().getAttribute("aria-label").catch(() => null)
      // Back to the Communities list (a conversation may be pushed over it), then pick Orwell on the rail.
      await voltarALista(page).catch(() => {})
      await page.locator(`.carril-comunidades .carril-comunidade[aria-label="${OFICIAL}"]`).first().click()
      await page.waitForFunction((nome) => document.querySelector(".carril-comunidades .carril-comunidade.active")?.getAttribute("aria-label") === nome, OFICIAL, { timeout: 10_000 }).catch(() => {})
      await voltarALista(page).catch(() => {})
      await page.waitForTimeout(500)
      await page.locator("nav.separadores").getByRole("button", { name: "Explorar", exact: true }).click()
      await page.locator("nav.separadores").getByRole("button", { name: "Comunidades", exact: true }).click()
      await page.waitForFunction((nome) => document.querySelector(".carril-comunidades .carril-comunidade.active")?.getAttribute("aria-label") === nome, OUTRA, { timeout: 10_000 }).catch(() => {})
      check(`${motor} 390px: the Communities tab marks the first in the order (Lagar)`, (await activa()) === OUTRA, String(await activa()))
      await page.setViewportSize({ width: 1366, height: 860 })
      check(`${motor}: the server's frames were held on each reload (the official community was late)`, atrasar.vezes >= 4, String(atrasar.vezes))
      check(`${motor}: no page error`, erros.length === 0, erros.slice(0, 2).join(" | "))
    } finally {
      await browser.close()
    }
  }
} finally {
  await srv.fechar()
}
process.exit(resumo() ? 0 : 1)
