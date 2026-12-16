/**
 * From an invite link to the first message sent (1.4.16, F10a and F10b).
 *
 *   npm run build && node --dns-result-order=ipv4first scripts/medir-primeira-mensagem.mjs [--motor=chromium|webkit] [--cpu=4] [--saida=<file.json>]
 *
 * Ana (this core, in Node) founds a community, makes its invite link and stays
 * online. A FRESH browser at 390 px opens the link and does the least a person
 * can do: the gate screens it meets, the name and the password, "Criar conta",
 * then the first message. The script counts what it had to do:
 *
 *   - screens: the gate screens met before the app (the target is 2: the
 *     create screen and the app);
 *   - fields: the fields it had to fill (the target is 2: name and password);
 *   - clicks: the buttons it had to press (not the server field this local
 *     run needs: a page on "localhost" assumes the dev server, see below);
 *   - ms: from opening the link to Ana's core receiving the message. Chromium
 *     runs with the CPU slowed `--cpu` times (CDP); WebKit runs as it is.
 *
 * It does not pass or fail: it measures. The numbers go to the console and to
 * `--saida` (default `.verify-data/medir-primeira-mensagem/<time>.json`).
 * One browser at a time. LOCAL AND DISPOSABLE: ports 8794 and 8795, never production.
 */
import { mkdirSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { chromium, webkit } from "playwright"
import * as core from "@enclave/client-core"
import { moradaDeSala } from "@enclave/protocol"
import { levantarServidor, RAIZ } from "./servidor-descartavel.mjs"

const MOTORES = { chromium, webkit }
const arg = (nome, omissao) => process.argv.find((a) => a.startsWith(`--${nome}=`))?.split("=")[1] ?? omissao
const escolhidos = arg("motor") ? [arg("motor")] : ["chromium", "webkit"]
const CPU = Number(arg("cpu", 4))
const SAIDA = arg("saida", join(RAIZ, ".verify-data/medir-primeira-mensagem", `${new Date().toISOString().replace(/[:.]/g, "-")}.json`))
const FRASE = "frase-de-medida-2026"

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

const wait = (ms) => new Promise((r) => setTimeout(r, ms))
async function until(predicate, ms = 60_000, step = 200) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await Promise.resolve().then(predicate).catch(() => false)) return true
    await wait(step)
  }
  return false
}

const srv = await levantarServidor({ frente: 8794, servidor: 8795, etiqueta: "primeira-mensagem" })
const resultados = []
let ana = null

async function contaDaAna() {
  const vault = new core.Vault(new MemoryVaultBackend())
  await vault.create("frase-passe-de-teste")
  const session = new core.Session(vault, { armazem: new core.ArmazemEmMemoria() })
  const identity = await session.createIdentity(srv.NOME)
  await session.escolherSalaComum?.(false)
  await session.connect()
  await session.updateProfile({ displayName: "Ana", donations: [] })
  return { session, address: identity.address }
}

/** A new community and its link, with Ana online to hear the first message. */
async function comunidadeComLigacao(nome) {
  const canal = moradaDeSala(srv.NOME)
  await ana.session.createSpace(canal, [], nome)
  await until(() => ana.session.founderOf(canal) === ana.address, 30_000)
  const link = await ana.session.inviteLinks().create(canal, { origin: `http://${srv.NOME}/app` })
  await wait(1_500)
  return { canal, link }
}

/** One measured run in one browser. */
async function medir(motorNome) {
  const { canal, link } = await comunidadeComLigacao(`Medida ${motorNome}`)
  const texto = `primeira mensagem ${motorNome} ${Date.now()}`
  let recebidaEm = 0
  const largar = ana.session.on("message", (mensagem) => {
    if (mensagem.channel === canal && mensagem.payload?.t === "message" && mensagem.payload.body === texto && !recebidaEm) recebidaEm = Date.now()
  })

  const browser = await MOTORES[motorNome].launch()
  const conta = { ecras: [], campos: 0, cliques: 0 }
  try {
    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: "pt-PT" })
    // The language only: the script reads Portuguese.
    await ctx.addInitScript(() => localStorage.setItem("enclave.lingua", "pt"))
    const page = await ctx.newPage()
    if (motorNome === "chromium" && CPU > 1) {
      const cdp = await ctx.newCDPSession(page)
      await cdp.send("Emulation.setCPUThrottlingRate", { rate: CPU })
    }
    const clicar = async (alvo) => {
      await alvo.click()
      conta.cliques += 1
    }
    const preencher = async (alvo, valor) => {
      await alvo.fill(valor)
      conta.campos += 1
    }

    const inicio = Date.now()
    await page.goto(link, { waitUntil: "domcontentloaded" })

    const bemVindo = page.getByRole("heading", { name: "Bem-vindo ao Orwell" })
    const formulario = page.getByRole("form", { name: "Criar conta" })
    await bemVindo.or(formulario).first().waitFor({ timeout: 90_000 })
    if (await bemVindo.count()) {
      conta.ecras.push("bem-vindo")
      await clicar(page.getByRole("button", { name: "Criar conta", exact: true }))
      await formulario.waitFor({ timeout: 30_000 })
    }
    conta.ecras.push("criar-conta")
    /*
      Test only, not counted: on a "localhost" page the app assumes the dev
      server (localhost:8448, `defaultServer` in Setup.tsx), so the disposable
      server is set in "Opções avançadas". On a real host the page's host is the
      server and this step does not exist.
    */
    await page.getByRole("button", { name: "Opções avançadas" }).click()
    const campoDoServidor = page.getByLabel("Servidor")
    await campoDoServidor.fill(srv.NOME)
    await campoDoServidor.blur()
    await page.getByRole("button", { name: "Opções avançadas" }).click()
    await preencher(page.locator('.gate input[autocomplete="nickname"]'), "Bruno")
    await preencher(page.locator('input[name="new-password"]'), FRASE)
    const outraVez = page.locator('input[name="confirm-password"]')
    if (await outraVez.count()) await preencher(outraVez, FRASE)
    const criar = formulario.getByRole("button", { name: "Criar conta", exact: true })
    await criar.and(page.locator(":enabled")).waitFor({ timeout: 60_000 })
    await clicar(criar)
    const criadoEm = Date.now()

    // Since 1.4.16 nothing comes between the form and the app.
    const caixa = page.locator('textarea:is([placeholder="Escreve uma mensagem"], [aria-label="Escreve uma mensagem"])')
    const naApp = await page.locator(".app").first().waitFor({ timeout: 180_000 }).then(() => true, () => false)
    if (!naApp) {
      await page.screenshot({ path: SAIDA.replace(/\.json$/, `-${motorNome}-portao.png`) })
      throw new Error(`the app did not open: ${(await page.locator("body").innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 400)}`)
    }
    conta.ecras.push("app")
    /*
      The community the link joined: open when it opens on its own, else the
      fewest taps to reach its conversation (on a phone, the community line).
      Each tap is counted.
    */
    const nomeDaComunidade = `Medida ${motorNome}`
    for (let tentativa = 0; tentativa < 3 && !(await caixa.isVisible().catch(() => false)); tentativa++) {
      const linha = page.getByText(nomeDaComunidade, { exact: true }).first()
      const apareceu = await linha.or(caixa).first().waitFor({ timeout: 90_000 }).then(() => true, () => false)
      if (!apareceu) break
      if (await caixa.isVisible().catch(() => false)) break
      await page.waitForTimeout(500)
      if (await caixa.isVisible().catch(() => false)) break
      await clicar(linha)
      await caixa.waitFor({ timeout: 10_000 }).catch(() => {})
    }
    if (!(await caixa.isVisible().catch(() => false))) await page.screenshot({ path: SAIDA.replace(/\.json$/, `-${motorNome}.png`) })
    await caixa.waitFor({ timeout: 30_000 })
    const naAppEm = Date.now()

    await caixa.click()
    conta.cliques += 1
    await caixa.fill(texto)
    // On a touch screen Enter is a new line: the send button sends.
    await clicar(page.locator("form.chat-composer .composer-enviar").first())
    const chegou = await until(() => recebidaEm > 0, 90_000)
    const resultado = {
      motor: motorNome,
      cpu: motorNome === "chromium" ? CPU : 1,
      ecras: conta.ecras.length,
      quais: conta.ecras,
      campos: conta.campos,
      cliques: conta.cliques,
      chegou,
      ms: chegou ? recebidaEm - inicio : null,
      msAteCriar: criadoEm - inicio,
      msDeCriarAteAApp: naAppEm - criadoEm,
    }
    console.log(`${motorNome}: ${JSON.stringify(resultado)}`)
    resultados.push(resultado)
  } finally {
    largar?.()
    await browser.close()
  }
}

try {
  ana = await contaDaAna()
  for (const motor of escolhidos) await medir(motor)
} finally {
  ana?.session.disconnect()
  await srv.fechar()
}

mkdirSync(dirname(SAIDA), { recursive: true })
writeFileSync(SAIDA, `${JSON.stringify({ quando: new Date().toISOString(), resultados }, null, 2)}\n`)
console.log(`\nguardado em ${SAIDA}`)
process.exit(resultados.length === escolhidos.length && resultados.every((r) => r.chegou) ? 0 : 1)
