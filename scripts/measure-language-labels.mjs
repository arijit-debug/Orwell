/**
 * Which labels do not fit, in one language, on a phone (390x844).
 *
 *   node scripts/measure-language-labels.mjs            (pl against en, Chromium)
 *   node scripts/measure-language-labels.mjs pl pt      (any languages; the first is measured, the rest are the baseline)
 *
 * Needs `npm run build` first (the web in apps/web/dist and the server in
 * apps/server/dist). ALL LOCAL AND DISPOSABLE: `servidor-descartavel.mjs`, its
 * own ports, and no way to point it at production.
 *
 * Why it exists (1.4.14): a new language is longer than English, and the
 * `medir-*.mjs` scripts cannot tell, because they look for Portuguese text by
 * name. This one looks for no text at all. It creates an account in
 * Portuguese (the scripts' language), switches the language the way a person
 * does (Settings, the language pill, with the browser in that language so the
 * pill exists), and walks the phone screens by their structure: the four tabs,
 * every entry of "You", every Settings section, the Friends sub-tabs, and the
 * empty conversation's actions. On each screen it lists the visible labels
 * that are cut (`scrollWidth` wider than the box) or leave the screen.
 *
 * The same walk runs in the baseline languages. A label that overflows only in
 * the measured language is the finding; one that overflows in every language
 * is a layout matter, printed apart. Screenshots go to `capturas/labels-*`.
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { chromium } from "playwright"
import { criarConta } from "./conta.mjs"
import { abrirNoTu, appAberta, voltarALista } from "./separadores.mjs"
import { levantarServidor, RAIZ } from "./servidor-descartavel.mjs"

const [measured = "pl", ...rest] = process.argv.slice(2)
const baseline = rest.length > 0 ? rest : ["en"]
const LOCALES = { pl: "pl-PL", en: "en-GB", pt: "pt-PT" }
const NAMES = { pl: "Polski", en: "English", pt: "Português" }
const CAPTURES = join(RAIZ, "capturas")
mkdirSync(CAPTURES, { recursive: true })

/** Runs in the page: every visible label that is cut or leaves the screen. */
function overflowsInPage() {
  const width = window.innerWidth
  const LABELS = "button, a, [role=tab], label, h1, h2, h3, legend, th, summary, .chip, [class*=titulo], [class*=title], [class*=rotulo], [class*=label]"
  const pathOf = (el) => {
    const parts = []
    for (let node = el; node && node !== document.body; node = node.parentElement) {
      const index = node.parentElement ? [...node.parentElement.children].filter((c) => c.tagName === node.tagName).indexOf(node) : 0
      parts.unshift(`${node.tagName.toLowerCase()}:${index}`)
    }
    return parts.join(">")
  }
  const scrollsSideways = (el) => {
    for (let node = el.parentElement; node; node = node.parentElement) {
      const style = getComputedStyle(node)
      if ((style.overflowX === "auto" || style.overflowX === "scroll") && node.scrollWidth > node.clientWidth + 1) return true
    }
    return false
  }
  const found = []
  for (const el of document.querySelectorAll(LABELS)) {
    const box = el.getBoundingClientRect()
    if (box.width === 0 || box.height === 0 || box.bottom < 0 || box.top > window.innerHeight) continue
    const style = getComputedStyle(el)
    if (style.visibility === "hidden" || style.display === "none") continue
    const text = (el.innerText || el.textContent || "").trim().replace(/\s+/g, " ")
    if (!text) continue
    const cut = el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 1
    const offScreen = (box.right > width + 1 || box.left < -1) && !scrollsSideways(el)
    if (cut || offScreen) {
      found.push({ path: pathOf(el), text: text.slice(0, 80), cls: String(el.className || "").slice(0, 60), box: Math.round(el.clientWidth), needs: Math.round(el.scrollWidth), offScreen })
    }
  }
  return found
}

const pause = (page, ms) => page.waitForTimeout(ms)

async function measure(page, screen, results, language) {
  await pause(page, 400)
  const found = await page.evaluate(overflowsInPage)
  results.push(...found.map((f) => ({ ...f, screen })))
  if (language === measured) await page.screenshot({ path: join(CAPTURES, `labels-${language}-${screen.replace(/[^a-z0-9-]+/gi, "_")}.png`) }).catch(() => {})
}

async function tab(page, index) {
  await voltarALista(page)
  await page.locator(".separadores button").nth(index).click({ timeout: 5_000 })
  await pause(page, 300)
  await voltarALista(page)
}

/** The whole walk, in one language. */
async function walk(browser, server, language) {
  const context = await browser.newContext({ locale: LOCALES[language], viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const page = await context.newPage()
  const results = []
  /** One screen of the walk: a screen that does not open is reported, and the walk goes on. */
  const step = async (screen, run) => {
    try {
      await run()
    } catch (error) {
      console.log(`  ${language}: ${screen} did not open (${String(error.message).split("\n")[0]})`)
    }
  }
  try {
    await page.goto(server.APP, { waitUntil: "domcontentloaded" })
    await criarConta(page, { nome: `Medida ${language}`.slice(0, 12), servidor: server.NOME, canalOficial: false })
    await appAberta(page, 90_000)
    // Switch the language as a person does: Settings, the pill named in its own language.
    await abrirNoTu(page, "Configurações")
    const sections = page.locator(".settings-seccoes-item")
    if (await sections.count()) await sections.first().click()
    await page.getByRole("button", { name: NAMES[language], exact: true }).click({ timeout: 10_000 })
    await pause(page, 500)

    const tabs = await page.locator(".separadores button").count()
    for (let i = 0; i < tabs; i++) {
      await step(`tab-${i}`, async () => {
        await tab(page, i)
        await measure(page, `tab-${i}`, results, language)
      })
      // The sub-tabs of the screen (Friends: All, Online, Pending...), each one.
      const subTabs = await page.locator(".people-tabs button:visible").count()
      for (let s = 0; s < subTabs; s++) {
        await step(`tab-${i}-sub-${s}`, async () => {
          await page.locator(".people-tabs button:visible").nth(s).click({ timeout: 5_000 })
          await measure(page, `tab-${i}-sub-${s}`, results, language)
        })
      }
      // The icon buttons of the header (the "+" that creates a community...): open, measure, close.
      const headerButtons = await page.locator(".topbar button[aria-label]:visible, .sidebar-header button[aria-label]:visible").count()
      for (let b = 0; b < headerButtons; b++) {
        await step(`tab-${i}-header-${b}`, async () => {
          await tab(page, i)
          await page.locator(".topbar button[aria-label]:visible, .sidebar-header button[aria-label]:visible").nth(b).click({ timeout: 5_000 })
          await measure(page, `tab-${i}-header-${b}`, results, language)
          await page.keyboard.press("Escape").catch(() => {})
        })
      }
    }

    // A community of one's own: create it through the header "+", then measure what it opens and its list of rooms.
    await step("community", async () => {
      await tab(page, 0)
      await page.locator(".topbar button[aria-label]:visible, .sidebar-header button[aria-label]:visible").first().click({ timeout: 5_000 })
      const name = page.locator('[role="dialog"] input:visible').first()
      await name.fill("Medida")
      await name.press("Enter")
      await page.locator('[role="dialog"]').first().waitFor({ state: "detached", timeout: 30_000 }).catch(() => {})
      await pause(page, 1_500)
      await measure(page, "community-open", results, language)
      await voltarALista(page)
      await measure(page, "community-rooms", results, language)
    })

    // The empty conversation's actions (Explore, Create a community), when it has them.
    await tab(page, 0)
    const actions = await page.locator(".empty-state button").count()
    for (let i = 0; i < actions; i++) {
      await step(`empty-action-${i}`, async () => {
        await tab(page, 0)
        await page.locator(".empty-state button").nth(i).click({ timeout: 5_000 })
        await measure(page, `empty-action-${i}`, results, language)
        await page.keyboard.press("Escape").catch(() => {})
      })
    }

    // Every entry of "You" (the last tab), and every Settings section inside it.
    const lastTab = tabs - 1
    await tab(page, lastTab)
    const entries = await page.locator("button.menu-do-tu-entrada").count()
    for (let i = 0; i < entries; i++) {
      let settingsSections = 0
      await step(`you-${i}`, async () => {
        await tab(page, lastTab)
        await page.locator("button.menu-do-tu-entrada").nth(i).click({ timeout: 5_000 })
        await measure(page, `you-${i}`, results, language)
        settingsSections = await page.locator(".settings-seccoes-item").count()
      })
      for (let s = 0; s < settingsSections; s++) {
        await step(`you-${i}-section-${s}`, async () => {
          if (s > 0) {
            await tab(page, lastTab)
            await page.locator("button.menu-do-tu-entrada").nth(i).click({ timeout: 5_000 })
          }
          await page.locator(".settings-seccoes-item").nth(s).click({ timeout: 5_000 })
          await measure(page, `you-${i}-section-${s}`, results, language)
        })
      }
    }
  } finally {
    await context.close()
  }
  return results
}

const browser = await chromium.launch({ headless: true })
let server
const all = {}
try {
  let port = 8841
  for (const language of [measured, ...baseline]) {
    server = await levantarServidor({ frente: port, servidor: port + 1, etiqueta: `labels-${language}` })
    all[language] = await walk(browser, server, language)
    server.fechar()
    server = null
    port += 2
  }
} finally {
  server?.fechar()
  await browser.close()
}

const key = (f) => `${f.screen}|${f.path}`
const inBaseline = new Set(baseline.flatMap((language) => all[language].map(key)))
const onlyHere = all[measured].filter((f) => !inBaseline.has(key(f)))
const everywhere = all[measured].filter((f) => inBaseline.has(key(f)))
const report = join(CAPTURES, `labels-${measured}.json`)
writeFileSync(report, JSON.stringify({ measured, baseline, onlyHere, everywhere, all }, null, 1))

console.log(`\nLabels that overflow only in "${measured}" at 390 px: ${onlyHere.length}`)
for (const f of onlyHere) console.log(`  ${f.screen.padEnd(22)} ${f.offScreen ? "off screen" : `${f.needs}/${f.box} px`}  "${f.text}"  .${f.cls}`)
console.log(`\nOverflowing in every language (layout, not wording): ${everywhere.length}`)
for (const f of everywhere) console.log(`  ${f.screen.padEnd(22)} "${f.text}"`)
console.log(`\nReport: ${report}`)
process.exit(0)
