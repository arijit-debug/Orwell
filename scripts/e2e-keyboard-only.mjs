/**
 * The conversation with the keyboard only, and what the screen reader gets (1.4.16, F11), in real browsers.
 *
 *   npm run build
 *   node scripts/e2e-keyboard-only.mjs          (chromium, webkit, firefox; E2E_MOTORES=chromium for one)
 *
 * Two accounts. Nuno (a Node core) founds the Orwell community. Vera (the browser) joins it at
 * account creation. From there on, no mouse: Tab to the Orwell row and Enter; Nuno sends three
 * messages; Tab to the last one, R to reply, type, Enter.
 *
 * What is checked, in the accessibility tree (`locator.ariaSnapshot()`):
 *  - the message list is a `log` with the room in its label, and it is not live;
 *  - the live region (a separate `log`, polite) has one line per message Nuno sent, "Nuno: ...";
 *  - Vera's own reply adds no line;
 *  - the reply went out, and quotes Nuno's message.
 * Local by construction (`servidor-descartavel.mjs`), ports 8973 and 8974.
 */
import { join } from "node:path"
import * as core from "@enclave/client-core"
import { chromium, firefox, webkit } from "playwright"
import { criarConta, passarOFicheiroDaConta } from "./conta.mjs"
import { verificador } from "./fase7-comum.mjs"
import { RAIZ, levantarServidor } from "./servidor-descartavel.mjs"

const MOTORES = (process.env.E2E_MOTORES ?? "chromium,webkit,firefox").split(",").map((m) => m.trim()).filter(Boolean)
const TIPOS = { chromium, webkit, firefox }
const { check, resumo } = verificador()

class CofreEmMemoria {
  bytes = null
  supportsOsProtection = false
  async read() { return this.bytes }
  async write(b) { this.bytes = b }
  async clear() { this.bytes = null }
}

async function esperarAte(predicado, rotulo, prazoMs = 30_000) {
  const inicio = Date.now()
  while (Date.now() - inicio < prazoMs) {
    if (await predicado()) return true
    await new Promise((r) => setTimeout(r, 250))
  }
  console.log(`  (timed out waiting for: ${rotulo})`)
  return false
}

/**
 * Tab (WebKit: Alt+Tab, which reaches links and buttons there) until the focus is where
 * `alvo` says, at most `maximo` presses. Returns whether it got there.
 */
async function tabAte(page, motor, alvo, argumento = null, maximo = 250) {
  const tecla = motor === "webkit" ? "Alt+Tab" : "Tab"
  for (let i = 0; i < maximo; i++) {
    await page.keyboard.press(tecla)
    if (await page.evaluate(alvo, argumento)) return true
  }
  return false
}

const srv = await levantarServidor({ frente: 8973, servidor: 8974, etiqueta: "keyboard-only", contasAntigas: false, env: { ENCLAVE_SALA_PUBLICA: "on" } })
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
      const page = await ctx.newPage()
      const erros = []
      page.on("pageerror", (e) => erros.push(String(e?.message ?? e)))
      await page.goto(srv.APP)
      // Setup with the helpers (they click); the keyboard-only part starts below.
      await criarConta(page, { nome: `Vera${motor.slice(0, 2)}`, servidor: srv.NOME, canalOficial: true, ficheiro: false })
      await passarOFicheiroDaConta(page, { guardar: false })
      await page.locator(".sidebar .channel-row .channel-name", { hasText: "Orwell" }).first().waitFor({ timeout: 60_000 })

      // From here on: keyboard only. Open the Orwell community.
      await page.evaluate(() => (document.activeElement instanceof HTMLElement ? document.activeElement.blur() : undefined))
      const naLinha = await tabAte(page, motor, () => {
        const el = document.activeElement
        return !!el && !!el.closest(".channel-row") && (el.closest(".channel-row")?.textContent ?? "").includes("Orwell")
      })
      check(`${motor}: Tab reaches the Orwell row`, naLinha)
      await page.keyboard.press("Enter")
      const lista = page.locator(".timeline")
      await lista.waitFor({ timeout: 30_000 })
      // Let the opening settle: what is there on opening is not new.
      await page.waitForTimeout(1500)

      const regiao = page.locator('[role="log"][aria-live="polite"]')
      const arvoreDaLista = await lista.ariaSnapshot()
      check(`${motor}: the list is a log labelled with the room`, /^- log "Mensagens em [^"]+"/.test(arvoreDaLista), arvoreDaLista.split("\n")[0])
      check(`${motor}: the list is not live`, (await lista.getAttribute("aria-live")) === "off")
      check(`${motor}: the live region starts empty`, ((await regiao.textContent()) ?? "") === "")

      // Nuno writes three lines, live.
      const marca = `${motor}-${Date.now()}`
      for (let i = 1; i <= 3; i++) {
        await nuno.send(SALA, core.mensagemAEnviar(`linha ${i} ${marca}`, undefined, {}, { id: `k-${marca}-${i}`, sentAt: Date.now() }))
      }
      await page.locator(".message", { hasText: `linha 3 ${marca}` }).waitFor({ timeout: 30_000 })
      const tres = await esperarAte(async () => ((await regiao.textContent()) ?? "").includes(`linha 3 ${marca}`), "three lines in the live region", 10_000)
      const arvoreDaRegiao = await regiao.ariaSnapshot()
      check(`${motor}: the live region has a line for each of Nuno's messages`, tres && [1, 2, 3].every((i) => arvoreDaRegiao.includes(`Nuno: linha ${i} ${marca}`)), arvoreDaRegiao)

      // Tab to the last message, R to reply, type, Enter.
      const focoNaLinha = await tabAte(
        page,
        motor,
        (texto) => {
          const el = document.activeElement
          return !!el && !!el.closest(".message") && (el.closest(".message")?.textContent ?? "").includes(texto)
        },
        `linha 3 ${marca}`,
        400,
      )
      check(`${motor}: Tab reaches Nuno's last message`, focoNaLinha)
      await page.keyboard.press("r")
      const caixa = page.locator(".chat-composer textarea").first()
      const naCaixa = await esperarAte(async () => caixa.evaluate((el) => el === document.activeElement).catch(() => false), "focus in the box after R", 5_000)
      const aResponder = await page.locator(".composer-resposta").first().isVisible().catch(() => false)
      check(`${motor}: R puts the focus in the box, replying`, naCaixa && aResponder)
      const resposta = `resposta ${marca}`
      await page.keyboard.type(resposta)
      await page.keyboard.press("Enter")
      const saiu = await page.locator(".message", { hasText: resposta }).first().waitFor({ timeout: 30_000 }).then(() => true, () => false)
      check(`${motor}: the reply went out`, saiu)
      // Once confirmed, the line carries the quote of Nuno's message.
      const citada = await page
        .locator(".message", { hasText: resposta })
        .locator(".message-citacao")
        .first()
        .waitFor({ timeout: 30_000 })
        .then(() => true, () => false)
      check(`${motor}: the reply quotes Nuno's line`, citada)
      await page.waitForTimeout(1000)
      check(`${motor}: an own message adds no line`, !((await regiao.textContent()) ?? "").includes(resposta))

      await page.screenshot({ path: join(RAIZ, "capturas", `keyboard-only-${motor}.png`) })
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
