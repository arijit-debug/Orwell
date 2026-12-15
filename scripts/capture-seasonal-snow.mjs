/**
 * Captures of the seasonal touches (1.4.14) at 1280 and 390 px, with the
 * browser clock on 20 December, on a disposable server (ports 8794 and 8795).
 *
 *   npm run build && node --dns-result-order=ipv4first scripts/capture-seasonal-snow.mjs [output folder]
 *
 * For each width: the opening screen with snow, and a conversation right after
 * "Boas festas a todos!" is sent. At 1280 also the Light and Aurora themes
 * (opening and conversation), the "Seasonal touches" switch in Settings, and
 * proof that with the switch off neither snowfall plays.
 *
 * The snow canvas is the only `canvas.neve` in the page; each step checks it is
 * there (or not), `aria-hidden`, and takes no pointer.
 */
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { chromium } from "playwright"
import { criarConta, memorizarSessao } from "./conta.mjs"
import { criarCanal, dentro, dizer, espera, ouviu, verificador } from "./fase7-comum.mjs"
import { levantarServidor, RAIZ } from "./servidor-descartavel.mjs"

const SAIDA = process.argv[2] ?? join(RAIZ, ".verify-data/seasonal-snow")
mkdirSync(SAIDA, { recursive: true })
const DIA = new Date(2026, 11, 20, 18, 0, 0)
const { check, resumo } = verificador()
const srv = await levantarServidor({ frente: 8794, servidor: 8795, sfu: 0, etiqueta: "seasonal-snow" })
const browser = await chromium.launch({ headless: true })

/** The snow canvas, as the page sees it. */
async function neve(page) {
  return page.evaluate(() => {
    const c = document.querySelector("canvas.neve")
    if (!c) return null
    const r = c.getBoundingClientRect()
    return { ariaHidden: c.getAttribute("aria-hidden"), pointer: getComputedStyle(c).pointerEvents, position: getComputedStyle(c).position, w: r.width, h: r.height }
  })
}

async function esperarNeve(page, ms = 15_000) {
  return page
    .waitForSelector("canvas.neve", { timeout: ms, state: "attached" })
    .then(() => true, () => false)
}

async function aberturaComNeve(page, nome, rotulo) {
  const viu = await esperarNeve(page)
  await espera(900)
  const c = await neve(page)
  check(`${rotulo}: snow over the opening`, viu && c !== null && c.w > 0)
  check(`${rotulo}: the opening's snow is decorative (aria-hidden, no pointer, fixed)`, c?.ariaHidden === "true" && c?.pointer === "none" && c?.position === "fixed")
  check(`${rotulo}: the opening is on screen`, (await page.locator(".abertura").count()) > 0)
  await page.screenshot({ path: join(SAIDA, nome) })
}

async function conversaComNeve(page, frase, nome, rotulo) {
  const antes = await page.locator("textarea").first().boundingBox()
  await dizer(page, frase)
  const viu = await esperarNeve(page, 5_000)
  await ouviu(page, frase)
  await espera(700)
  const c = await neve(page)
  check(`${rotulo}: snow over the conversation`, viu && c !== null)
  check(`${rotulo}: decorative (aria-hidden, no pointer, fixed)`, c?.ariaHidden === "true" && c?.pointer === "none" && c?.position === "fixed")
  const depois = await page.locator("textarea").first().boundingBox()
  check(`${rotulo}: the input bar did not move`, antes !== null && depois !== null && Math.abs(antes.y - depois.y) < 1 && Math.abs(antes.x - depois.x) < 1)
  check(`${rotulo}: focus stays in the input bar`, await page.evaluate(() => document.activeElement?.tagName === "TEXTAREA"))
  await page.screenshot({ path: join(SAIDA, nome) })
  // About 3 s, then gone.
  await espera(3_000)
  check(`${rotulo}: the snow is gone after about 3 s`, (await neve(page)) === null)
}

async function temaENova(page, tema) {
  await page.evaluate((t) => {
    const prefs = JSON.parse(localStorage.getItem("enclave.prefs") ?? "{}")
    localStorage.setItem("enclave.prefs", JSON.stringify({ ...prefs, tema: t, chosen: true }))
  }, tema)
  await page.reload({ waitUntil: "domcontentloaded" })
}

try {
  for (const [largura, altura] of [
    [1280, 860],
    [390, 844],
  ]) {
    const ctx = await browser.newContext({ locale: "pt-PT", viewport: { width: largura, height: altura } })
    const page = await ctx.newPage()
    await page.clock.install({ time: DIA })
    await page.goto(srv.APP, { waitUntil: "domcontentloaded" })
    await aberturaComNeve(page, `splash-dark-${largura}.png`, `${largura} dark`)
    await criarConta(page, { nome: `Neve${largura}`, servidor: srv.NOME })
    await dentro(page)
    if (largura === 1280) await memorizarSessao(page)
    await criarCanal(page, `festas${largura}`)
    await dizer(page, "Olá a todos")
    await ouviu(page, "Olá a todos")
    await conversaComNeve(page, "Boas festas a todos!", `conversation-dark-${largura}.png`, `${largura} dark`)

    if (largura === 1280) {
      // A second greeting inside 30 s in the same room: no snow.
      await dizer(page, "Feliz Natal!")
      await ouviu(page, "Feliz Natal!")
      await espera(600)
      check("1280: a second greeting within 30 s does not snow", (await neve(page)) === null)

      for (const tema of ["claro", "aurora"]) {
        await temaENova(page, tema)
        await aberturaComNeve(page, `splash-${tema === "claro" ? "light" : "aurora"}-1280.png`, `1280 ${tema}`)
        await dentro(page)
        await ouviu(page, "Olá a todos", 30_000)
        await page.clock.fastForward("00:31")
        await conversaComNeve(page, tema === "claro" ? "Merry Christmas!" : "Wesołych Świąt!", `conversation-${tema === "claro" ? "light" : "aurora"}-1280.png`, `1280 ${tema}`)
      }
      await temaENova(page, "escuro")
      await dentro(page)

      // The switch, in Settings, next to the theme.
      await page.getByRole("button", { name: "Configurações", exact: true }).first().click()
      const interruptor = page.getByRole("switch", { name: "Toques da época" })
      await interruptor.waitFor({ timeout: 30_000 })
      check("1280: the switch is on by default", (await interruptor.getAttribute("aria-checked")) === "true")
      await interruptor.scrollIntoViewIfNeeded()
      await page.screenshot({ path: join(SAIDA, "settings-on-1280.png") })
      await interruptor.click()
      check("1280: the switch turns off", (await interruptor.getAttribute("aria-checked")) === "false")
      await page.screenshot({ path: join(SAIDA, "settings-off-1280.png") })

      // Off: no snow at start-up, none after a greeting.
      await page.reload({ waitUntil: "domcontentloaded" })
      check("1280 off: no snow over the opening", !(await esperarNeve(page, 4_000)))
      await dentro(page)
      await ouviu(page, "Olá a todos", 30_000)
      await page.clock.fastForward("00:31")
      await dizer(page, "Boas festas outra vez")
      await ouviu(page, "Boas festas outra vez")
      check("1280 off: no snow after a greeting", !(await esperarNeve(page, 2_000)))
    }
    await ctx.close()
  }
} catch (erro) {
  check("the script reached the end", false, String(erro?.message ?? erro).split("\n")[0])
}
await browser.close().catch(() => {})
srv.fechar()
process.exit(resumo() ? 0 : 1)
