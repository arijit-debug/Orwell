/**
 * "Make public" in a real browser, for a founder alone and for a founder with an old device
 * of the same account (Error 384 and Error 393).
 *   npm run build
 *   E2E_CORE_1410=<built worktree at 1.4.10> node scripts/e2e-error-384-make-public.mjs
 *
 * Chromium, the web app of this build, a disposable server with Explore on. The interface
 * runs in Portuguese, as the other scripts do; the selectors are its labels.
 *  1. A new account creates the community "Olaria" and opens Properties, Invites, "Show this
 *     community in Explore", ticks the box and presses "Make public": no error, and the tab
 *     says the community is public. At 1280 px.
 *  2. The same with the community "Horta" at 390 px (the sheet open, the window made narrow).
 *  3. The account adds a second device that runs 1.4.10 (the core of an old worktree, in
 *     Node, named "Mac · Orwell app"). It goes offline. The account creates "Lagar": the
 *     old device is seated from the key packages it published. "Make public" answers
 *     Error 393 with the device's name and a "Revoke Mac · Orwell app" button, at 1280 and
 *     390 px. The person revokes the device (the same question as Settings, Devices) and
 *     presses "Make public" again: the community is public.
 *
 * Screenshots in `capturas/error-384-*`. Ports 8796 and 8797.
 */
import { existsSync, mkdirSync } from "node:fs"
import { join, resolve } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"
import { chromium } from "playwright"
import { criarConta } from "./conta.mjs"
import { verificador } from "./fase7-comum.mjs"
import { abrirJuntarUmAparelho } from "./juntar-aparelho.mjs"
import { levantarServidor } from "./servidor-descartavel.mjs"

const RAIZ = fileURLToPath(new URL("..", import.meta.url))
const CAPTURAS = join(RAIZ, "capturas")
mkdirSync(CAPTURAS, { recursive: true })
const OLD_DIR = resolve(process.env.E2E_CORE_1410 ?? fileURLToPath(new URL("../../core-1410", import.meta.url)))
if (!existsSync(join(OLD_DIR, "packages/client-core/dist/index.js"))) {
  console.error("E2E_CORE_1410 must name a built worktree of 1.4.10.")
  process.exit(2)
}
const antigo = await import(pathToFileURL(join(OLD_DIR, "packages/client-core/dist/index.js")).href)

/** The interface's own labels (pt-PT). */
const T = {
  propriedades: "Propriedades",
  folha: "Propriedades da comunidade",
  convites: "Convites",
  mostrar: "Mostrar esta comunidade no Explorar",
  antes: "Antes de tornares esta comunidade pública",
  percebo: "Percebo, e esta comunidade não tem conteúdo sexual.",
  tornarPublica: "Tornar pública",
  publica: /^Pública no Explorar desde /,
  revogar: "Revogar",
  revogarEste: "Revogar este aparelho?",
  mac: "Mac · Orwell app",
}

const { check, resumo } = verificador()
const wait = (ms) => new Promise((r) => setTimeout(r, ms))
const PORTS = { frente: Number(process.env.E2E_PORTA_DA_FRENTE ?? 8796), servidor: Number(process.env.E2E_PORTA_DO_SERVIDOR ?? 8797) }
const srv = await levantarServidor({ ...PORTS, etiqueta: "error-384-browser", env: { ENCLAVE_EXPLORAR: "on" } })
const browser = await chromium.launch()
let velho = null

class MemoryVaultBackend {
  bytes = null
  supportsOsProtection = false
  async read() {
    return this.bytes
  }
  async write(bytes) {
    this.bytes = bytes
  }
  async clear() {
    this.bytes = null
  }
}

function pairPhase(session, phase, ms = 60_000) {
  return new Promise((ok, fail) => {
    const timer = setTimeout(() => {
      off()
      fail(new Error(`pairing never reached ${phase}`))
    }, ms)
    const off = session.on("pair", (event) => {
      if (event.fase === phase) {
        clearTimeout(timer)
        off()
        ok(event)
      } else if (event.fase === "falhou") {
        clearTimeout(timer)
        off()
        fail(new Error(`pairing failed: ${event.razao}`))
      }
    })
  })
}

async function criarComunidade(page, nome) {
  await page.getByRole("button", { name: "Criar comunidade" }).first().click()
  await page.locator("form.prompt input").first().fill(nome)
  await page.locator("form.prompt button.primary").first().click()
  await page.locator(".channel-row").filter({ hasText: nome }).first().waitFor({ timeout: 30_000 })
  await wait(1_000)
}

/** Properties of the community, on the Invites tab. Returns the sheet. */
async function abrirConvites(page, nome) {
  await page.locator(".channel-row").filter({ hasText: nome }).first().click({ button: "right" })
  await page.getByRole("menuitem", { name: T.propriedades }).click()
  const folha = page.getByRole("dialog", { name: T.folha })
  await folha.waitFor({ timeout: 10_000 })
  await folha.getByRole("tab", { name: T.convites, exact: true }).click()
  await folha.getByRole("switch", { name: T.mostrar }).waitFor({ timeout: 15_000 })
  return folha
}

/** The switch, the box, "Make public". The confirmation sheet is opened only when it is not open yet. */
async function tornarPublica(folha) {
  const confirmar = folha.getByRole("dialog", { name: T.antes })
  if ((await confirmar.count()) === 0) {
    await folha.getByRole("switch", { name: T.mostrar }).click()
    await confirmar.waitFor({ timeout: 5_000 })
    await confirmar.getByRole("checkbox", { name: T.percebo }).check()
  }
  await confirmar.getByRole("button", { name: T.tornarPublica, exact: true }).click()
}

const ficouPublica = (folha) => folha.getByText(T.publica).waitFor({ timeout: 30_000 }).then(() => true, () => false)
const semRolagem = (page) => page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)
const fechar = async (page, folha) => {
  await page.keyboard.press("Escape")
  await folha.waitFor({ state: "detached", timeout: 5_000 }).catch(() => {})
}

let page = null
try {
  const contexto = await browser.newContext({ locale: "pt-PT", viewport: { width: 1280, height: 800 } })
  page = await contexto.newPage()
  const erros = []
  page.on("pageerror", (e) => erros.push(String(e.message).slice(0, 200)))
  await page.goto(srv.APP, { waitUntil: "domcontentloaded" })
  await criarConta(page, { nome: "Rui", servidor: srv.NOME, canalOficial: false })
  await page.getByRole("button", { name: "Configurações", exact: true }).first().waitFor({ timeout: 90_000 })

  // ------------------------------------------------------------ 1. alone, 1280 px
  console.log("\n=== 1. alone on this version, 1280 px ===")
  await criarComunidade(page, "Olaria")
  let folha = await abrirConvites(page, "Olaria")
  await folha.getByRole("switch", { name: T.mostrar }).click()
  await folha.getByRole("dialog", { name: T.antes }).getByRole("checkbox", { name: T.percebo }).check()
  await page.screenshot({ path: join(CAPTURAS, "error-384-alone-confirm-1280.png") })
  await tornarPublica(folha)
  check("1280: Make public works for a founder alone", await ficouPublica(folha))
  check("1280: no error on screen", (await folha.getByRole("alert").count()) === 0, await folha.getByRole("alert").allInnerTexts().then((t) => t.join(" | ")))
  check("1280: the switch is on", await folha.getByRole("switch", { name: T.mostrar }).isChecked())
  await page.screenshot({ path: join(CAPTURAS, "error-384-alone-public-1280.png") })
  await fechar(page, folha)

  // ------------------------------------------------------------ 2. alone, 390 px
  console.log("\n=== 2. alone on this version, 390 px ===")
  await criarComunidade(page, "Horta")
  folha = await abrirConvites(page, "Horta")
  await page.setViewportSize({ width: 390, height: 844 })
  await wait(400)
  await folha.getByRole("switch", { name: T.mostrar }).scrollIntoViewIfNeeded()
  await folha.getByRole("switch", { name: T.mostrar }).click()
  await folha.getByRole("dialog", { name: T.antes }).getByRole("checkbox", { name: T.percebo }).check()
  await page.screenshot({ path: join(CAPTURAS, "error-384-alone-confirm-390.png") })
  await tornarPublica(folha)
  check("390: Make public works for a founder alone", await ficouPublica(folha))
  check("390: no error on screen", (await folha.getByRole("alert").count()) === 0)
  check("390: the page does not scroll sideways", await semRolagem(page))
  await folha.getByText(T.publica).scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(CAPTURAS, "error-384-alone-public-390.png") })
  await page.setViewportSize({ width: 1280, height: 800 })
  await wait(300)
  await fechar(page, folha)

  // ------------------------------------------------------------ 3. an old device of the same account
  console.log("\n=== 3. a second device of the account runs 1.4.10 and is offline ===")
  const { folha: juntar, link } = await abrirJuntarUmAparelho(page)
  const vault = new antigo.Vault(new MemoryVaultBackend())
  await vault.create("frase-do-aparelho-antigo")
  velho = new antigo.Session(vault, { armazem: new antigo.ArmazemEmMemoria(), descricaoDoAparelho: { tipo: "mac", cliente: "Orwell app" } })
  const sas = pairPhase(velho, "sas")
  velho.emparelharComoConvidado(link)
  await sas
  await juntar.locator(".sas-palavras").waitFor({ timeout: 30_000 })
  const certificado = pairPhase(velho, "certificado")
  await velho.confirmarSas()
  await juntar.getByRole("button", { name: "Sim, juntar o aparelho" }).click()
  await certificado
  velho.loadIdentity()
  await velho.connect()
  velho.concluirEmparelhamento()
  check("the 1.4.10 device joins the account", await juntar.getByText("O aparelho novo já está na conta.").waitFor({ timeout: 90_000 }).then(() => true, () => false))
  await juntar.getByRole("button", { name: "Fechar" }).first().click().catch(() => {})
  await wait(4_000)
  velho.disconnect()
  // Out of Settings, back to the communities.
  await page.locator(".rail").getByRole("button", { name: "Comunidades", exact: true }).first().click()
  await page.locator(".channel-row").filter({ hasText: "Olaria" }).first().waitFor({ timeout: 15_000 })

  await criarComunidade(page, "Lagar")
  // The old device is seated from the key packages it published (a few seconds after the creation).
  await wait(8_000)
  folha = await abrirConvites(page, "Lagar")
  await tornarPublica(folha)
  const aviso = folha.getByRole("alert")
  const mostrou = await aviso.waitFor({ timeout: 30_000 }).then(() => true, () => false)
  const texto = mostrou ? (await aviso.innerText()).replace(/\s+/g, " ") : ""
  check("1280: Error 393 shows, not Error 384", /Erro 393/.test(texto) && !/Erro 384/.test(texto), texto)
  check("1280: the message names the device", texto.includes(`(${T.mac})`), texto)
  // "Revogar Mac · Orwell app": the verb of Settings, Devices, then the device's name.
  const botao = folha.getByRole("button").filter({ hasText: T.mac })
  check("1280: with a button to revoke that device", (await botao.count()) === 1 && (await botao.innerText()).startsWith(T.revogar))
  await aviso.scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(CAPTURAS, "error-384-own-device-1280.png") })
  console.log(`  o que o ecrã diz: ${texto}`)

  await page.setViewportSize({ width: 390, height: 844 })
  await wait(400)
  await botao.scrollIntoViewIfNeeded()
  check("390: the page does not scroll sideways", await semRolagem(page))
  const caixa = await botao.boundingBox()
  check("390: the revoke button fits the window", caixa !== null && caixa.x >= 0 && caixa.x + caixa.width <= 390, JSON.stringify(caixa))
  await page.screenshot({ path: join(CAPTURAS, "error-384-own-device-390.png") })

  await botao.click()
  const pergunta = page.getByRole("alertdialog").filter({ hasText: T.revogarEste })
  check("390: Revoke asks first, with the question of Settings, Devices", await pergunta.waitFor({ timeout: 5_000 }).then(() => true, () => false))
  // After the dialog's opening motion.
  await wait(700)
  await page.screenshot({ path: join(CAPTURAS, "error-384-revoke-question-390.png") })
  await pergunta.getByRole("button", { name: T.revogar, exact: true }).click()
  check("390: the error leaves when the device is revoked", await aviso.waitFor({ state: "detached", timeout: 60_000 }).then(() => true, () => false))
  await tornarPublica(folha)
  check("390: and Make public works", await ficouPublica(folha))
  check("390: no error on screen", (await folha.getByRole("alert").count()) === 0, await folha.getByRole("alert").allInnerTexts().then((t) => t.join(" | ")))
  await folha.getByText(T.publica).scrollIntoViewIfNeeded()
  await page.screenshot({ path: join(CAPTURAS, "error-384-after-revoke-390.png") })
  await page.setViewportSize({ width: 1280, height: 800 })
  await wait(300)
  await page.screenshot({ path: join(CAPTURAS, "error-384-after-revoke-1280.png") })
  check("no page error in the browser", erros.length === 0, erros.join(" | "))
} catch (erro) {
  check(`the script ran to the end (${String(erro?.stack ?? erro).split("\n").slice(0, 6).join(" / ")})`, false)
  await page?.screenshot({ path: join(CAPTURAS, "error-384-failed.png") }).catch(() => {})
} finally {
  velho?.disconnect()
  await browser.close().catch(() => {})
  await srv.fechar()
}
process.exit(resumo() ? 0 : 1)
