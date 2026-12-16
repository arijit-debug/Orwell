/**
 * The four text sizes in real browsers (1.4.16, F12).
 *
 *   npm run build
 *   node scripts/e2e-text-size.mjs          (chromium, webkit, firefox; E2E_MOTORES=chromium for one)
 *
 * Vera (the browser) is in the Orwell community; Nuno (a Node core) wrote a long line there.
 * For each size (Small, Normal, Large, Very large) at 1280, 390 and 320 px:
 *  - the page has no horizontal scroll;
 *  - the font tokens on the root are the ones of that size;
 *  - the message line and the text box do not cut their text;
 *  - the text box's buttons are 24 px or more;
 *  - at 320 px, with the box empty, the placeholder is on one line inside the box and,
 *    when it is shortened, ends with an ellipsis (Firefox cut it in the middle before).
 * Then, in Chromium:
 *  - Settings, Account: choosing "Muito grande" in the radio group applies at once;
 *  - two tabs: tab B, opened after the change, has the same size, also after taking the turn.
 * The proof for two devices of one account is the unit test: the size is in `localStorage`
 * only and is not among the preferences that travel (`preferenciasDaConta.test.ts`).
 * Screenshots go to `capturas/text-size-<engine>-<size>-<width>.png`.
 * Local by construction (`servidor-descartavel.mjs`), ports 8977 and 8978.
 */
import { join } from "node:path"
import * as core from "@enclave/client-core"
import { chromium, firefox, webkit } from "playwright"
import { FRASE } from "./ambiente.mjs"
import { criarConta, passarOFicheiroDaConta } from "./conta.mjs"
import { verificador } from "./fase7-comum.mjs"
import { RAIZ, levantarServidor } from "./servidor-descartavel.mjs"

const MOTORES = (process.env.E2E_MOTORES ?? "chromium,webkit,firefox").split(",").map((m) => m.trim()).filter(Boolean)
const TIPOS = { chromium, webkit, firefox }
const LARGURAS = [1280, 390, 320]
const BASE = { 0: 13, 1: 14, 2: 16, 3: 18 }
const NOMES = ["Pequeno", "Normal", "Grande", "Muito grande"]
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

/** Change the size as Settings does: on disk, then the event the app listens to. */
const mudarTamanho = (page, passo) =>
  page.evaluate((valor) => {
    const atual = JSON.parse(localStorage.getItem("enclave.prefs") ?? "{}")
    localStorage.setItem("enclave.prefs", JSON.stringify({ ...atual, tamanhoDoTexto: valor, chosen: true }))
    window.dispatchEvent(new Event("enclave:prefs"))
  }, passo)

/**
 * The empty box's placeholder: the text shown, its width on one line in the box's font
 * (a span outside the box, not the canvas `Composer` uses), and the box's content width.
 */
const medirPlaceholder = (page) =>
  page.evaluate(() => {
    const caixa = document.querySelector(".chat-composer textarea")
    if (!caixa) return null
    const estilo = getComputedStyle(caixa)
    const amostra = document.createElement("span")
    amostra.textContent = caixa.getAttribute("placeholder") ?? ""
    Object.assign(amostra.style, { position: "absolute", visibility: "hidden", whiteSpace: "nowrap", fontStyle: estilo.fontStyle, fontWeight: estilo.fontWeight, fontSize: estilo.fontSize, fontFamily: estilo.fontFamily, letterSpacing: estilo.letterSpacing })
    document.body.append(amostra)
    const texto = amostra.getBoundingClientRect().width
    amostra.remove()
    const conteudo = caixa.clientWidth - parseFloat(estilo.paddingLeft) - parseFloat(estilo.paddingRight)
    return { visto: caixa.getAttribute("placeholder") ?? "", nome: caixa.getAttribute("aria-label"), texto, conteudo, vazia: caixa.value === "" }
  })

/** What is measured on screen, in one pass. */
const medir = (page) =>
  page.evaluate(() => {
    const raiz = document.documentElement
    const visivel = (el) => {
      const r = el.getBoundingClientRect()
      const estilo = getComputedStyle(el)
      return r.width > 0 && r.height > 0 && estilo.visibility !== "hidden" && estilo.display !== "none"
    }
    const corpos = [...document.querySelectorAll(".message .message-body")].filter(visivel)
    const cortados = corpos.filter((el) => el.scrollWidth > el.clientWidth + 1).length
    const caixa = document.querySelector(".chat-composer textarea")
    const caixaCortada = caixa ? caixa.scrollWidth > caixa.clientWidth + 1 : null
    const linhaDaCaixa = caixa ? parseFloat(getComputedStyle(caixa).lineHeight) || parseFloat(getComputedStyle(caixa).fontSize) * 1.2 : 0
    const botoes = [...document.querySelectorAll(".chat-composer button")].filter(visivel)
    const pequenos = botoes
      .map((b) => b.getBoundingClientRect())
      .filter((r) => r.width < 24 || r.height < 24)
      .map((r) => `${Math.round(r.width)}x${Math.round(r.height)}`)
    return {
      texto: raiz.dataset.texto ?? null,
      base: getComputedStyle(raiz).getPropertyValue("--font-base").trim(),
      scrollHorizontal: raiz.scrollWidth > raiz.clientWidth + 1,
      corpos: corpos.length,
      cortados,
      caixaCortada,
      caixaCabe: caixa ? caixa.clientHeight + 1 >= linhaDaCaixa : null,
      pequenos,
    }
  })

const srv = await levantarServidor({ frente: 8977, servidor: 8978, etiqueta: "text-size", contasAntigas: false, env: { ENCLAVE_SALA_PUBLICA: "on" } })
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
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "pt-PT" })
      const page = await ctx.newPage()
      const erros = []
      page.on("pageerror", (e) => erros.push(String(e?.message ?? e)))
      await page.goto(srv.APP)
      await criarConta(page, { nome: `Vera${motor.slice(0, 2)}`, servidor: srv.NOME, canalOficial: true, ficheiro: false })
      await passarOFicheiroDaConta(page, { guardar: false })
      await page.locator(".sidebar .channel-row .channel-name", { hasText: "Orwell" }).first().click({ timeout: 60_000 })
      const marca = `${motor}-${Date.now()}`
      await nuno.send(
        SALA,
        core.mensagemAEnviar(`Uma linha comprida para medir o texto ${marca}: o montado ao fim da tarde, devagar, com tempo para ler tudo.`, undefined, {}, { id: `t-${marca}`, sentAt: Date.now() }),
      )
      await page.locator(".message", { hasText: marca }).waitFor({ timeout: 30_000 })
      await page.locator(".chat-composer textarea").first().fill("Olá a todos")

      for (const largura of LARGURAS) {
        await page.setViewportSize({ width: largura, height: largura >= 1000 ? 800 : 780 })
        // On the phone the conversation may sit behind the list: open it again.
        const naConversa = await page.locator(".message", { hasText: marca }).isVisible().catch(() => false)
        if (!naConversa) {
          await page.locator(".channel-row .channel-name", { hasText: "Orwell" }).first().click({ timeout: 10_000 }).catch(() => {})
          await page.locator(".message", { hasText: marca }).waitFor({ timeout: 15_000 }).catch(() => {})
        }
        for (const passo of [0, 1, 2, 3]) {
          await mudarTamanho(page, passo)
          await esperarAte(async () => (await page.evaluate(() => document.documentElement.dataset.texto)) === String(passo), `size ${passo}`, 5_000)
          await page.waitForTimeout(250)
          const m = await medir(page)
          const rotulo = `${motor} ${largura}px ${NOMES[passo]}`
          check(`${rotulo}: the root has the size`, m.texto === String(passo) && m.base === `${BASE[passo]}px`, `${m.texto} ${m.base}`)
          check(`${rotulo}: no horizontal scroll`, !m.scrollHorizontal)
          check(`${rotulo}: the message line does not cut its text`, m.corpos > 0 && m.cortados === 0, `${m.cortados}/${m.corpos}`)
          check(`${rotulo}: the text box does not cut its text`, m.caixaCortada === false && m.caixaCabe === true, JSON.stringify({ c: m.caixaCortada, h: m.caixaCabe }))
          check(`${rotulo}: the text box's buttons are 24 px or more`, m.pequenos.length === 0, m.pequenos.join(" "))
          if (passo === 0 || passo === 3) await page.screenshot({ path: join(RAIZ, "capturas", `text-size-${motor}-${passo}-${largura}.png`) })
          if (largura === 320) {
            const caixaDeEscrita = page.locator(".chat-composer textarea").first()
            await caixaDeEscrita.fill("")
            await page.waitForTimeout(150)
            const p = await medirPlaceholder(page)
            const encurtado = p !== null && p.nome !== null
            check(
              `${rotulo}: the empty box's placeholder is on one line inside the box`,
              p !== null && p.vazia && p.texto <= p.conteudo + 0.5,
              p ? `${p.texto.toFixed(1)} <= ${p.conteudo.toFixed(1)} "${p.visto}"` : "no box",
            )
            check(
              `${rotulo}: a shortened placeholder ends with an ellipsis and keeps the whole text as the name`,
              p !== null && (!encurtado || (p.visto.endsWith("…") && p.nome.startsWith(p.visto.slice(0, -1)))),
              p ? `"${p.visto}" / ${p.nome ?? "-"}` : "no box",
            )
            await page.locator(".chat-composer").first().screenshot({ path: join(RAIZ, "capturas", `text-size-${motor}-${passo}-320-placeholder.png`) })
            await caixaDeEscrita.fill("Olá a todos")
          }
        }
      }
      await mudarTamanho(page, 1)
      await page.setViewportSize({ width: 1280, height: 800 })

      if (motor === "chromium") {
        // Settings, Account: the radio group applies at once.
        await page.getByRole("button", { name: "Configurações", exact: true }).first().click({ timeout: 10_000 })
        const grupo = page.getByRole("radiogroup", { name: "Tamanho do texto" })
        const naConta = await grupo.waitFor({ timeout: 5_000 }).then(() => true, () => false)
        if (!naConta) await page.getByRole("button", { name: "Conta", exact: true }).first().click({ timeout: 10_000 }).catch(() => {})
        await grupo.getByRole("radio", { name: "Muito grande" }).click({ timeout: 10_000 })
        const aplicado = await esperarAte(async () => (await page.evaluate(() => document.documentElement.dataset.texto)) === "3", "size 3 from Settings", 5_000)
        check("chromium, Settings: choosing Very large applies at once", aplicado)
        await page.screenshot({ path: join(RAIZ, "capturas", "text-size-chromium-definicoes.png") })

        // Two tabs: B opens after the change, and has it.
        const b = await ctx.newPage()
        await b.goto(srv.APP, { waitUntil: "domcontentloaded" })
        await b.getByText("Já tens o Orwell aberto noutro separador.").first().waitFor({ timeout: 30_000 })
        check("chromium, two tabs: B already has the size while it waits", (await b.evaluate(() => document.documentElement.dataset.texto)) === "3")
        await b.getByRole("button", { name: "Usar este separador", exact: true }).click({ timeout: 10_000 })
        const campo = b.locator('.gate-card input[type="password"]').first()
        const dentro = b.getByRole("button", { name: "Configurações", exact: true }).first()
        await campo.or(dentro).first().waitFor({ timeout: 60_000 })
        if (await campo.isVisible().catch(() => false)) {
          await campo.fill(FRASE)
          await b.getByRole("button", { name: "Entrar", exact: true }).click()
        }
        await dentro.waitFor({ timeout: 90_000 })
        check("chromium, two tabs: B has the size after taking the turn", (await b.evaluate(() => document.documentElement.dataset.texto)) === "3")
        await b.close()
      }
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
