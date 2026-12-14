/**
 * The founder and the admins share the screen (1.4.13), in the product, with the
 * production server settings: public room on, Explore on, SFU on.
 *
 *   npm run build && node scripts/e2e-ecra-do-fundador.mjs
 *   npm run build && ALVO=secretaria node scripts/e2e-ecra-do-fundador.mjs   # the desktop app
 *
 * A Node core (Nuno) founds the public room (the Orwell community), makes the voice
 * room "voz" there and makes Ana an admin. Ana, in Chromium at 1366 px, founds her
 * own community too. In each voice room, as admin and as founder, the "Share screen"
 * button must be in the call bar, enabled, and a click must start a share.
 * LOCAL AND DISPOSABLE: ports 8791 to 8793, 127.0.0.1 only.
 */
import { chromium } from "playwright"
import * as core from "@enclave/client-core"
import { criarConta, passarOFicheiroDaConta } from "./conta.mjs"
import { abrirComunidade, appAberta, irPara } from "./separadores.mjs"
import { portaoPronto, verificador } from "./fase7-comum.mjs"
import { levantarServidor } from "./servidor-descartavel.mjs"
import { criarCanal } from "./sfu-prova-fase2/montagem.mjs"

const { check, resumo } = verificador()
const LARGURA = Number(process.env.LARGURA ?? 1366)
const ARGS = [
  "--use-fake-ui-for-media-stream",
  "--use-fake-device-for-media-stream",
  "--auto-select-desktop-capture-source=Entire screen",
  "--autoplay-policy=no-user-gesture-required",
]

class CofreEmMemoria {
  bytes = null
  supportsOsProtection = false
  async read() { return this.bytes }
  async write(b) { this.bytes = b }
  async clear() { this.bytes = null }
}

/** What the call bar offers for the screen, and the note under it. */
const BARRA = () => {
  const barra = document.querySelector(".call-barra")
  const ecra = [...(barra?.querySelectorAll("[data-ecra]") ?? [])].map((b) => ({
    label: b.getAttribute("aria-label"),
    bloqueado: b.getAttribute("aria-disabled") === "true",
    dica: b.getAttribute("data-tip"),
  }))
  const nota = [...document.querySelectorAll(".call-note")].map((n) => n.textContent)
  const botoes = [...(barra?.querySelectorAll("button") ?? [])].map((b) => b.getAttribute("aria-label"))
  return { barra: barra !== null, ecra, nota, botoes, temGetDisplayMedia: typeof navigator.mediaDevices?.getDisplayMedia === "function" }
}

async function provarNaSala(page, rotulo, nomeDaSala) {
  const voz = page.locator(".room-row button.room").filter({ has: page.locator(".room-name", { hasText: new RegExp(`^${nomeDaSala}$`) }) }).first()
  const vista = await voz.waitFor({ timeout: 60_000 }).then(() => true, () => false)
  check(`${rotulo}: the voice room is listed`, vista)
  if (!vista) return
  await voz.click()
  check(`${rotulo}: in the call`, await page.locator(".call-barra").waitFor({ timeout: 60_000 }).then(() => true, () => false))
  await page.waitForTimeout(4000)
  const estado = await page.evaluate(BARRA)
  if (process.env.CAPTURAS) await page.screenshot({ path: `${process.env.CAPTURAS}/${rotulo.replace(/[^a-z]+/gi, "-")}-${LARGURA}.png` })
  console.log(`${rotulo}:`, JSON.stringify(estado))
  const botao = estado.ecra.find((b) => !b.bloqueado)
  check(`${rotulo}: the Share screen button is offered and enabled`, botao !== undefined, JSON.stringify(estado.ecra) + " " + JSON.stringify(estado.nota))
  if (!botao) return
  await page.locator(".call-barra [data-ecra]:not([aria-disabled='true'])").first().click()
  // The desktop app opens its own source picker first: pick the first screen.
  const fonte = page.locator(".ecra-fonte").first()
  if (await fonte.waitFor({ timeout: 5000 }).then(() => true, () => false)) await fonte.click()
  const partilha = await page.getByRole("button", { name: /Parar de partilhar/ }).first().waitFor({ timeout: 20_000 }).then(() => true, () => false)
  check(`${rotulo}: a click starts the share`, partilha)
  if (partilha) await page.getByRole("button", { name: /Parar de partilhar/ }).first().click()
  else {
    const avisos = await page.locator(".toast, [role=alert], [role=status]").allTextContents().catch(() => [])
    console.log(`${rotulo}: no share; picker=${await page.locator(".ecra-fonte").count()} notices=${JSON.stringify(avisos)}`)
    await page.keyboard.press("Escape")
  }
  await page.getByRole("button", { name: /Sair da chamada|Desligar/ }).first().click().catch(() => {})
  await page.waitForTimeout(1500)
}

const srv = await levantarServidor({
  frente: 8791,
  servidor: 8792,
  sfu: 8793,
  etiqueta: "ecra-do-fundador",
  env: { ENCLAVE_SALA_PUBLICA: "on", ENCLAVE_EXPLORAR: "on" },
})
let browser
let secretaria
let nuno
try {
  const vault = new core.Vault(new CofreEmMemoria())
  await vault.create("frase-de-teste-do-no")
  nuno = new core.Session(vault)
  await nuno.createIdentity(srv.NOME)
  await nuno.escolherSalaComum(true)
  await nuno.connect()
  await nuno.updateProfile({ displayName: "Nuno", donations: [] })
  await new Promise((r) => setTimeout(r, 1500))
  const SALA = `!orwell:${srv.NOME}`
  await nuno.upsertRoom(SALA, { room: "voz", name: "voz", kind: "voice" })

  let page
  if (process.env.ALVO === "secretaria") {
    const { abrirSecretaria } = await import("./secretaria.mjs")
    secretaria = await abrirSecretaria({ rotulo: "ana" })
    page = secretaria.page
    await page.setViewportSize({ width: LARGURA, height: 860 }).catch(() => {})
    await portaoPronto(page)
  } else {
    browser = await chromium.launch({ headless: true, args: ARGS })
    const ctx = await browser.newContext({ locale: "pt-PT", permissions: ["microphone", "camera"], viewport: { width: LARGURA, height: 860 } })
    page = await ctx.newPage()
    await page.goto(srv.APP, { waitUntil: "domcontentloaded" })
  }
  page.on("pageerror", (e) => console.log(`PAGEERROR ${e.message}`))
  await criarConta(page, { nome: "Ana", servidor: srv.NOME, ficheiro: false })
  await passarOFicheiroDaConta(page, { guardar: false })
  await appAberta(page)
  const ana = await page.evaluate(() => document.querySelector("[data-endereco-proprio]")?.getAttribute("data-endereco-proprio") ?? null)
  // Ana's address, from the public room roster on the node side.
  const anaAddress = ana ?? (await (async () => {
    for (let i = 0; i < 60; i++) {
      const outro = nuno.membersOf?.(SALA)?.map(String).find((a) => a !== nuno.identity.address)
      if (outro) return outro
      const quem = nuno.salaPublica?.membros?.find?.((a) => a !== nuno.identity.address)
      if (quem) return quem
      await new Promise((r) => setTimeout(r, 1000))
    }
    return null
  })())
  console.log("Ana:", anaAddress)
  if (anaAddress) {
    await nuno.assignRoles(SALA, anaAddress, ["admin"])
    check("Ana is an admin of the Orwell community", true)
  } else check("Ana's address is known to the node", false)

  await abrirComunidade(page, "Orwell")
  await irPara(page, "comunidades").catch(() => {})
  await provarNaSala(page, "admin, Orwell community", "voz")

  // Ana founds her own community; it starts with a voice room "voz".
  await criarCanal(page, "Fundada")
  await provarNaSala(page, "founder, own community", "voz")

  // A private voice room, made on screen by the founder.
  await page.locator(".room-row button.room-new").first().click()
  await page.getByRole("button", { name: "Voz", exact: true }).click()
  await page.getByRole("switch", { name: "Sala privada" }).click()
  await page.locator(".new-room input, .sheet input, dialog input").first().fill("vozprivada")
  await page.getByRole("button", { name: "Criar", exact: true }).click()
  await page.waitForTimeout(4000)
  await provarNaSala(page, "founder, private voice room", "vozprivada")
} catch (erro) {
  check("the run reached the end", false, String(erro?.message ?? erro).split("\n")[0])
} finally {
  nuno?.disconnect()
  await browser?.close().catch(() => {})
  await secretaria?.fechar().catch(() => {})
  await srv.parar?.().catch?.(() => {})
  await srv.fechar?.().catch?.(() => {})
}
process.exit(resumo() ? 0 : 1)
