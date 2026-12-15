/**
 * The voice room dot (1.4.14, owner), in a real browser: free is a fluorescent green, in use a
 * REC red that pulses slowly (slower again with reduced motion, never stopped).
 *
 *   npm run build
 *   node scripts/capturar-sala-de-voz.mjs [output folder]     (default: capturas/)
 *
 * One account founds a community (its "voz" room is a voice room). For Dark, Light and
 * Aurora, at 1280 and 390 px: the room free (green dot, "livre" in its name), then the account
 * joins the call (REC dot, "em uso, 1 pessoa"), then it leaves and the dot is green again.
 * With `reducedMotion: "reduce"` the REC pulse runs at 4.8 s instead of 2.4 s.
 * Local by construction (`servidor-descartavel.mjs`), ports 8881 and 8882.
 */
import { mkdirSync } from "node:fs"
import { join, resolve } from "node:path"
import { chromium } from "playwright"
import { criarConta, memorizarSessao } from "./conta.mjs"
import { criarCanal, dentro, espera, verificador } from "./fase7-comum.mjs"
import { voltarALista } from "./separadores.mjs"
import { RAIZ, levantarServidor } from "./servidor-descartavel.mjs"

const SAIDA = resolve(process.argv[2] ?? join(RAIZ, "capturas"))
mkdirSync(SAIDA, { recursive: true })
const { check, resumo } = verificador()
const ARGS = ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"]

/** The "voz" row: its glyph's classes, its accessible text, and the svg's running animation. */
async function estadoDaVoz(page) {
  return page.evaluate(() => {
    const botao = [...document.querySelectorAll(".room-row button.room")].find((b) => b.querySelector(".room-name")?.textContent === "voz")
    const glifo = botao?.querySelector(".room-glyph")
    const svg = glifo?.querySelector("svg")
    const estilo = svg ? getComputedStyle(svg) : null
    return {
      classes: glifo?.className ?? null,
      texto: botao?.textContent ?? null,
      animacao: estilo ? `${estilo.animationName} ${estilo.animationDuration}` : null,
      cor: glifo ? getComputedStyle(glifo).color : null,
    }
  })
}

async function tema(page, nome) {
  await page.evaluate((t) => {
    const prefs = JSON.parse(localStorage.getItem("enclave.prefs") ?? "{}")
    localStorage.setItem("enclave.prefs", JSON.stringify({ ...prefs, tema: t, chosen: true }))
  }, nome)
  await page.reload({ waitUntil: "domcontentloaded" })
  await dentro(page)
}

/** On the phone, the community's room list (the Communities tab, nothing pushed over it). */
async function verLista(page) {
  // The opening screen lifts first (it can hold a few seconds after a reload).
  await page.locator(".abertura").first().waitFor({ state: "detached", timeout: 30_000 }).catch(() => {})
  await voltarALista(page).catch(() => {})
  await page.locator(".room-row").first().waitFor({ timeout: 30_000 })
}

async function entrarNaVoz(page) {
  const botao = page.locator(".room-row button.room").filter({ has: page.locator(".room-name", { hasText: /^voz$/ }) }).first()
  await botao.click()
  await page.waitForFunction(() => document.querySelector(".room-glyph.room-voz-rec") !== null, null, { timeout: 30_000 })
}

async function sairDaVoz(page) {
  // The visible "Sair da chamada": the call bar on a computer; on the phone, the call screen (open the room again).
  let sair = page.getByRole("button", { name: "Sair da chamada", exact: true }).locator("visible=true").first()
  if (!(await sair.count())) {
    await page.locator(".room-row button.room").filter({ has: page.locator(".room-name", { hasText: /^voz$/ }) }).first().click()
    sair = page.getByRole("button", { name: "Sair da chamada", exact: true }).locator("visible=true").first()
  }
  await sair.click({ timeout: 15_000 })
  await page.waitForFunction(() => document.querySelector(".room-glyph.room-voz-rec") === null, null, { timeout: 30_000 })
}

const srv = await levantarServidor({ frente: 8881, servidor: 8882, etiqueta: "sala-de-voz", contasAntigas: false })
const browser = await chromium.launch({ args: ARGS })
try {
  for (const [largura, altura] of [
    [1280, 860],
    [390, 844],
  ]) {
    const ctx = await browser.newContext({ locale: "pt-PT", viewport: { width: largura, height: altura }, permissions: ["microphone", "camera"] })
    const page = await ctx.newPage()
    const erros = []
    page.on("pageerror", (e) => erros.push(String(e?.message ?? e)))
    await page.goto(srv.APP, { waitUntil: "domcontentloaded" })
    await criarConta(page, { nome: `Voz${largura}`, servidor: srv.NOME, canalOficial: false })
    await dentro(page)
    if (largura === 1280) await memorizarSessao(page)
    await criarCanal(page, `estudio${largura}`)
    for (const nome of ["escuro", "claro", "aurora"]) {
      await tema(page, nome)
      await verLista(page)
      const livre = await estadoDaVoz(page)
      check(`${largura} ${nome}: free, green dot and "livre" in the name`, /room-voz-livre/.test(livre.classes ?? "") && /livre/.test(livre.texto ?? ""), JSON.stringify(livre))
      await page.screenshot({ path: join(SAIDA, `sala-de-voz-livre-${nome}-${largura}.png`), animations: "disabled" })
      await entrarNaVoz(page)
      await verLista(page)
      await espera(400)
      const emUso = await estadoDaVoz(page)
      check(`${largura} ${nome}: in use, REC dot, "em uso, 1 pessoa", pulsing at 2.4 s`, /room-voz-rec/.test(emUso.classes ?? "") && /em uso, 1 pessoa/.test(emUso.texto ?? "") && /^rec 2\.4s$/.test(emUso.animacao ?? ""), JSON.stringify(emUso))
      // The REC pulse at its first frame (full red): a still of a pulsing light.
      await page.screenshot({ path: join(SAIDA, `sala-de-voz-rec-${nome}-${largura}.png`), animations: "disabled" })
      await sairDaVoz(page).catch((e) => console.log(`  (leave: ${String(e?.message ?? e).split("\n")[0]})`))
      await verLista(page)
      const outraVez = await estadoDaVoz(page)
      check(`${largura} ${nome}: the last one leaves, green again`, /room-voz-livre/.test(outraVez.classes ?? ""), JSON.stringify(outraVez))
    }
    check(`${largura}: no page error`, erros.length === 0, erros.slice(0, 2).join(" | "))
    await ctx.close()
  }

  // Reduced motion: still animated, at twice the duration.
  const ctx = await browser.newContext({ locale: "pt-PT", viewport: { width: 1280, height: 860 }, permissions: ["microphone", "camera"], reducedMotion: "reduce" })
  const page = await ctx.newPage()
  await page.goto(srv.APP, { waitUntil: "domcontentloaded" })
  await criarConta(page, { nome: "VozCalma", servidor: srv.NOME, canalOficial: false })
  await dentro(page)
  await criarCanal(page, "estudiocalmo")
  await verLista(page)
  await entrarNaVoz(page)
  const calma = await estadoDaVoz(page)
  check("reduced motion: the REC dot still pulses, slower (rec-calmo 4.8 s)", /^rec-calmo 4\.8s$/.test(calma.animacao ?? ""), JSON.stringify(calma))
  await ctx.close()
} finally {
  await browser.close()
  await srv.fechar()
}
process.exit(resumo() ? 0 : 1)
