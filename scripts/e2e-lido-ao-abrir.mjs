/**
 * Notifications read on open (1.4.14), in real browsers.
 *
 *   npm run build
 *   node scripts/e2e-lido-ao-abrir.mjs                    (chromium; E2E_MOTORES=chromium,webkit for both)
 *
 * Vera (the browser) is in the Orwell community and has her own community "Lagar" open. Nuno
 * (a Node core, the founder of the Orwell community) mentions her there. Before: her bell says
 * 1 unread, the title says (n), and the page showed a system notice. She opens Orwell: the
 * bell has nothing unread, the title has no count, and the page's system notice was closed.
 * The page's `Notification` is wrapped (`addInitScript`) to count what was shown and closed.
 * Local by construction (`servidor-descartavel.mjs`), ports 8871 and 8872.
 */
import { join } from "node:path"
import * as core from "@enclave/client-core"
import { chromium, webkit } from "playwright"
import { criarConta, passarOFicheiroDaConta } from "./conta.mjs"
import { criarCanal, verificador } from "./fase7-comum.mjs"
import { RAIZ, levantarServidor } from "./servidor-descartavel.mjs"

const MOTORES = (process.env.E2E_MOTORES ?? "chromium").split(",").map((m) => m.trim()).filter(Boolean)
const TIPOS = { chromium, webkit }
const { check, resumo } = verificador()

class CofreEmMemoria {
  bytes = null
  supportsOsProtection = false
  async read() { return this.bytes }
  async write(b) { this.bytes = b }
  async clear() { this.bytes = null }
}

/** The page's notices, counted: shown and closed. Permission granted, as after the person allowed it. */
const ESPIA = `(() => {
  const Real = window.Notification
  window.__avisos = { mostrados: 0, fechados: 0 }
  class Espia {
    static get permission() { return "granted" }
    static requestPermission() { return Promise.resolve("granted") }
    constructor(titulo, opcoes) {
      window.__avisos.mostrados += 1
      this.titulo = titulo
      this.opcoes = opcoes
      this.onclick = null
    }
    close() { window.__avisos.fechados += 1 }
  }
  if (Real) window.Notification = Espia
})()`

async function esperarAte(predicado, rotulo, prazoMs = 30_000) {
  const inicio = Date.now()
  while (Date.now() - inicio < prazoMs) {
    if (await predicado()) return true
    await new Promise((r) => setTimeout(r, 250))
  }
  console.log(`  (timed out waiting for: ${rotulo})`)
  return false
}

const srv = await levantarServidor({ frente: 8871, servidor: 8872, etiqueta: "lido-ao-abrir", contasAntigas: false, env: { ENCLAVE_SALA_PUBLICA: "on", ENCLAVE_EXPLORAR: "on" } })
let nuno
try {
  const SALA = `!orwell:${srv.NOME}`
  const vault = new core.Vault(new CofreEmMemoria())
  await vault.create("frase-de-teste-do-nuno")
  nuno = new core.Session(vault)
  await nuno.createIdentity(srv.NOME)
  await nuno.escolherSalaComum(true)
  await nuno.connect()
  await nuno.updateProfile({ displayName: "Nuno", donations: [] })
  await esperarAte(() => nuno.salaPublica.juntos, "Nuno in the Orwell community")

  for (const motor of MOTORES) {
    const browser = await TIPOS[motor].launch()
    try {
      const ctx = await browser.newContext({ viewport: { width: 1366, height: 860 }, locale: "pt-PT" })
      await ctx.addInitScript(ESPIA)
      const page = await ctx.newPage()
      const erros = []
      page.on("pageerror", (e) => erros.push(String(e?.message ?? e)))
      await page.goto(srv.APP)
      const membros = async () => (await nuno.membrosVisiveis(SALA)).map(String)
      const antes = new Set(await membros())
      await criarConta(page, { nome: `Vera${motor.slice(0, 2)}`, servidor: srv.NOME, canalOficial: true, ficheiro: false })
      await passarOFicheiroDaConta(page, { guardar: false })
      await page.locator(".sidebar .channel-row .channel-name", { hasText: "Orwell" }).first().waitFor({ timeout: 60_000 })
      // Notices are on by default; the page's permission is granted by the wrapper.
      await criarCanal(page, "Lagar")
      // Vera's address, from the Orwell community's roster on Nuno's side.
      let vera = null
      await esperarAte(async () => {
        vera = (await membros()).find((a) => a !== nuno.identity.address && !antes.has(a)) ?? null
        return vera !== null
      }, "Vera's address")
      check(`${motor}: Vera is in the Orwell community (Nuno sees her)`, vera !== null, String(vera))

      // Nuno mentions her in Orwell while she reads Lagar.
      await nuno.send(SALA, core.mensagemAEnviar(`@Vera olá ${motor}`, undefined, { mentions: [vera] }, { id: `m-${motor}-${Date.now()}`, sentAt: Date.now() }))
      const sino1 = await page.getByRole("button", { name: "Notificações, 1 por ler" }).first().waitFor({ timeout: 30_000 }).then(() => true, () => false)
      check(`${motor}: before opening, the bell says 1 unread`, sino1)
      const comConta = await esperarAte(async () => /^\(\d+\)/.test(await page.title()), "the title with a count", 10_000)
      check(`${motor}: before opening, the title has a count`, comConta, await page.title())
      const avisos1 = await page.evaluate(() => window.__avisos)
      check(`${motor}: before opening, the page showed a system notice`, avisos1.mostrados >= 1, JSON.stringify(avisos1))
      await page.screenshot({ path: join(RAIZ, "capturas", `lido-ao-abrir-${motor}-antes.png`) })

      // She opens Orwell.
      await page.locator(".sidebar .channel-row .channel-name", { hasText: "Orwell" }).first().click()
      const sino2 = await page.getByRole("button", { name: "Notificações", exact: true }).first().waitFor({ timeout: 20_000 }).then(() => true, () => false)
      check(`${motor}: after opening, the bell has nothing unread`, sino2)
      const tituloLimpo = await esperarAte(async () => !/^\(\d+\)/.test(await page.title()), "the title without a count", 15_000)
      check(`${motor}: after opening, the title has no count`, tituloLimpo, await page.title())
      const fechado = await esperarAte(async () => (await page.evaluate(() => window.__avisos.fechados)) >= 1, "the notice closed", 15_000)
      check(`${motor}: after opening, the page's system notice was closed`, fechado, JSON.stringify(await page.evaluate(() => window.__avisos)))
      await page.screenshot({ path: join(RAIZ, "capturas", `lido-ao-abrir-${motor}-depois.png`) })
      check(`${motor}: no page error`, erros.length === 0, erros.slice(0, 2).join(" | "))
    } finally {
      await browser.close()
    }
  }
} finally {
  nuno?.disconnect?.()
  await srv.fechar()
}
process.exit(resumo() ? 0 : 1)
