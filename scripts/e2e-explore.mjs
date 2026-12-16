/**
 * Explore in real browsers (1.4.11): join a public community from its listing, with nobody online.
 *   npm run build
 *   node scripts/e2e-explore.mjs                      (chromium, webkit, firefox when installed)
 *   E2E_MOTORES=webkit node scripts/e2e-explore.mjs   (some of them)
 *
 * Ana (this core, in Node) founds a community, lists it in Explore with a description, and
 * goes offline. Then, in each engine, ONE AT A TIME, a FRESH browser profile:
 *  1. creates an account, opens Explore (the rail at 1280 px), finds the listing, opens it
 *     and presses Join: it is a member at once (the community is in its list).
 *  2. Layout of the Explore screen at 1280, 390 and 320 px: no horizontal page scroll and no
 *     element of the screen wider than the window.
 *  3. Phone (390 px, 1.4.13): the Explore tab with no switch; Tu > Marketplace, and back to Tu.
 *  4. Chromium only, two real tabs of the same profile: tab B waits, takes over, and its
 *     Explore shows the listing as already joined ("Abrir"), and the sort tab A chose.
 *
 * 1.4.16 (F3, P20), in each engine: at 1280 px the Explore column sits left of the grid and
 * right of the rail; "Mais membros" survives a reload; at 390 and 320 px a row of chips
 * replaces the column, every chip 44 px or taller, and the page never scrolls sideways (the
 * row scrolls inside itself). Chromium only: the account founds a community, makes it public,
 * and Explore lists it in "As tuas públicas"; its row opens Properties on the Invites tab.
 *
 * 1.4.16 (F4, P20.1), in each engine: Explore is its own chunk. With the chunk request cut
 * (`page.route`, `abort`), the screen shows "Erro 910" and is never blank; with the request
 * let through again, "Recarregar" brings Explore back with its cards.
 * At the end Ana comes back and counts the members: herself and one per engine.
 *
 * Local by construction (`servidor-descartavel.mjs`, with `ENCLAVE_EXPLORAR=on`), ports 8818
 * and 8819 (`E2E_PORTA_DA_FRENTE`, `E2E_PORTA_DO_SERVIDOR`). Screenshots in `capturas/explore-*`.
 */
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { chromium, firefox, webkit } from "playwright"
import * as core from "@enclave/client-core"
import { moradaDeSala } from "@enclave/protocol"
import { FRASE } from "./ambiente.mjs"
import { criarConta } from "./conta.mjs"
import { verificador } from "./fase7-comum.mjs"
import { RAIZ, levantarServidor } from "./servidor-descartavel.mjs"
import { temComunidade } from "./separadores.mjs"

const PORTS = { frente: Number(process.env.E2E_PORTA_DA_FRENTE ?? 8818), servidor: Number(process.env.E2E_PORTA_DO_SERVIDOR ?? 8819) }
const MOTORES = (process.env.E2E_MOTORES ?? "chromium,webkit,firefox").split(",").map((m) => m.trim()).filter(Boolean)
const TIPOS = { chromium, webkit, firefox }
const CAPTURAS = join(RAIZ, "capturas")
mkdirSync(CAPTURAS, { recursive: true })
const { check, resumo } = verificador()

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
async function until(predicate, ms = 60_000, step = 250) {
  const end = Date.now() + ms
  while (Date.now() < end) {
    if (await Promise.resolve().then(predicate).catch(() => false)) return true
    await wait(step)
  }
  return false
}

/** Script data (given to `createSpace` and `publish`), not interface text. */
const NOME = "Olaria"
const DESCRICAO = "Barro, rodas e fornos a lenha."
const NOMES_DAS_CONTAS = { chromium: "Rui", webkit: "Sara", firefox: "Tiago" }

const srv = await levantarServidor({ ...PORTS, etiqueta: "explore", env: { ENCLAVE_EXPLORAR: "on" } })
const APP = `http://${srv.NOME}/app/`
let ana = null

/** Every element of the Explore screen fits the window, and the page does not scroll sideways. */
async function cabeNoEcra(page) {
  return page.evaluate(() => {
    const largura = document.documentElement.clientWidth
    const ecra = document.querySelector(".marketplace-main")
    // The chips scroll sideways inside their own row (1.4.16): that row must fit, not each chip.
    const largos = ecra
      ? [...ecra.querySelectorAll("*")]
          .filter((el) => !el.parentElement?.closest(".explorar-chips") || el.classList.contains("explorar-chips"))
          .map((el) => ({ el, caixa: el.getBoundingClientRect() }))
          .filter(({ caixa }) => caixa.width > 0 && (caixa.right > largura + 1 || caixa.left < -1))
          .map(({ el, caixa }) => `${el.tagName.toLowerCase()}.${String(el.className).split(" ")[0]} ${Math.round(caixa.left)}..${Math.round(caixa.right)}`)
      : ["no .marketplace-main"]
    return { largura, rolagem: document.documentElement.scrollWidth, largos: largos.slice(0, 5) }
  })
}

/** `errors.codigo(910)` in pt.ts: built, as the interface builds it, from the word and the number. */
const ERRO_910 = ["Erro", 910].join(" ")
/** The row of "Forno" in "As tuas públicas": `explore.yoursManage("Forno")` in pt.ts (1.4.16). */
const LINHA_DA_FORNO = ["Abrir as Propriedades de", "Forno"].join(" ")

/** The sort radio that is checked, by its label. */
const ordemEscolhida = (page) => page.locator('[role="radiogroup"] [role="radio"][aria-checked="true"]').first().innerText().catch(() => "")

/** After a reload or a takeover: the password when the session is not kept, then the app. */
async function entrarDeNovo(page) {
  const campo = page.locator('.gate-card input[type="password"]').first()
  const app = page.getByRole("button", { name: "Configurações", exact: true }).first()
  await campo.or(app).first().waitFor({ timeout: 60_000 })
  if (await campo.isVisible().catch(() => false)) {
    await campo.fill(FRASE)
    await page.getByRole("button", { name: "Entrar", exact: true }).click()
  }
  await app.waitFor({ timeout: 90_000 })
}

const cartao = (page) => page.locator(".explorar-cartao", { has: page.getByRole("heading", { name: NOME, exact: true }) }).first()

/** Explore at the current width: the rail button on a computer, the tab on a phone. */
async function abrirExplorar(page) {
  const telemovel = (await page.locator(".app.telemovel").count()) > 0
  if (telemovel) await page.locator(".separadores").getByRole("button", { name: "Explorar", exact: true }).click({ timeout: 10_000 })
  else await page.getByRole("button", { name: "Explorar comunidades", exact: true }).first().click({ timeout: 10_000 })
  await page.locator(".marketplace-main").first().waitFor({ timeout: 15_000 })
}

try {
  // ------------------------------------------------------------ Ana lists and leaves
  const vault = new core.Vault(new MemoryVaultBackend())
  await vault.create("frase-passe-de-teste")
  const session = new core.Session(vault, { armazem: new core.ArmazemEmMemoria() })
  const identity = await session.createIdentity(srv.NOME)
  await session.escolherSalaComum?.(false)
  await session.connect()
  await session.updateProfile({ displayName: "Ana", donations: [] })
  ana = { session, address: identity.address }
  const canal = moradaDeSala(srv.NOME)
  await session.createSpace(canal, [], NOME)
  check("a Ana fundou a comunidade", await until(() => session.founderOf(canal) === ana.address, 30_000))
  check("o servidor tem o Explorar", await until(() => session.explore().available(), 10_000))
  await session.explore().publish(canal, { description: DESCRICAO })
  const { listings } = await session.explore().index()
  check("a comunidade está no índice do Explorar", listings.some((l) => l.canal === canal && l.descricao === DESCRICAO))
  await wait(1_500)
  session.disconnect()

  // ------------------------------------------------------------ each engine, one at a time
  const correram = []
  for (const motor of MOTORES) {
    console.log(`\n=== ${motor} ===`)
    let browser
    try {
      browser = await TIPOS[motor].launch()
    } catch (erro) {
      console.log(`${motor}: não abre (${String(erro?.message ?? erro).split("\n")[0]}); fica de fora`)
      continue
    }
    correram.push(motor)
    try {
      const contexto = await browser.newContext({ viewport: { width: 1280, height: 800 } })
      await contexto.addInitScript(() => {
        try {
          if (!localStorage.getItem("enclave.lingua")) localStorage.setItem("enclave.lingua", "pt")
        } catch {}
      })
      const page = await contexto.newPage()
      const erros = []
      page.on("pageerror", (e) => erros.push(e.message))
      const consola = []
      page.on("console", (m) => consola.push(`${m.type()} ${m.text()}`))
      await page.goto(APP, { waitUntil: "domcontentloaded" })
      // No account file: since 1.4.16 the helper saves it from Settings at 1280 px, and Settings then stays the
      // pushed view of the phone's Tu tab, over the Tu menu this script taps at 390 px. Explore needs no file.
      await criarConta(page, { nome: NOMES_DAS_CONTAS[motor], servidor: srv.NOME, canalOficial: false, ficheiro: false })
      await page.getByRole("button", { name: "Configurações", exact: true }).first().waitFor({ timeout: 90_000 })

      // 1. Explore, the listing, Join.
      await page.getByRole("button", { name: "Explorar comunidades", exact: true }).first().waitFor({ timeout: 30_000 })
      await abrirExplorar(page)
      const visto = await cartao(page).waitFor({ timeout: 30_000 }).then(() => true, () => false)
      check(`${motor}: o Explorar mostra a comunidade da Ana`, visto)
      check(`${motor}: com a descrição`, (await cartao(page).locator(".explorar-descricao").innerText().catch(() => "")) === DESCRICAO)
      await page.screenshot({ path: join(CAPTURAS, `explore-${motor}-1280.png`) })
      await cartao(page).click()
      const folha = page.locator(".explorar-folha")
      await folha.getByRole("button", { name: "Entrar", exact: true }).click({ timeout: 10_000 })
      const antes = Date.now()
      const membro = await temComunidade(page, NOME, 60_000)
      check(`${motor}: é membro logo, com a Ana offline (${Date.now() - antes} ms)`, membro)
      if (!membro) {
        console.log(`  ${motor}, o que a folha diz: ${(await folha.innerText().catch(() => "")).replace(/\s+/g, " ").slice(0, 300)}`)
        for (const linha of consola.filter((l) => /^(error|warning)/.test(l)).slice(-12)) console.log(`  ${motor} consola: ${linha.slice(0, 300)}`)
        await page.screenshot({ path: join(CAPTURAS, `explore-${motor}-sem-entrar.png`) })
      }

      // 2. Layout at 1280, 390 and 320.
      for (const largura of [1280, 390, 320]) {
        await page.setViewportSize({ width: largura, height: largura === 1280 ? 800 : 844 })
        await wait(400)
        await abrirExplorar(page)
        await cartao(page).waitFor({ timeout: 30_000 }).catch(() => {})
        const medida = await cabeNoEcra(page)
        check(
          `${motor} ${largura}px: nada mais largo do que o ecrã`,
          medida.rolagem <= medida.largura && medida.largos.length === 0,
          `scrollWidth ${medida.rolagem}, janela ${medida.largura}; ${medida.largos.join("; ")}`,
        )
        await page.screenshot({ path: join(CAPTURAS, `explore-${motor}-${largura}.png`), fullPage: true })
        // 1.4.13: on a computer Explore is its own page, as the Marketplace: no channel column
        // ("Settings", "Add friends") on its left, and the page starts right after the rail.
        if (largura === 1280) {
          const coluna = await page.locator("aside.sidebar").count()
          const [rail, pagina] = [await page.locator(".rail").first().boundingBox(), await page.locator("main.marketplace-main").first().boundingBox()]
          check(`${motor} 1280px: sem coluna dos canais ao lado do Explorar`, coluna === 0, String(coluna))
          check(`${motor} 1280px: o Explorar começa logo a seguir ao carril`, rail !== null && pagina !== null && pagina.x - (rail.x + rail.width) < 2, JSON.stringify({ rail, pagina }))
          // 1.4.16 (F3): the Explore column, between the rail and the grid; no tabs above the grid.
          const [colunaDoExplorar, grelha] = [await page.locator("nav.explorar-coluna").first().boundingBox(), await page.locator(".marketplace-grid").first().boundingBox()]
          check(
            `${motor} 1280px: a coluna do Explorar está à direita do carril e à esquerda da grelha`,
            rail !== null && colunaDoExplorar !== null && grelha !== null && colunaDoExplorar.x >= rail.x + rail.width - 1 && colunaDoExplorar.x + colunaDoExplorar.width <= grelha.x + 1,
            JSON.stringify({ rail, colunaDoExplorar, grelha }),
          )
          check(`${motor} 1280px: sem abas por cima da grelha`, (await page.locator(".marketplace-main .marketplace-tabs").count()) === 0)
        } else {
          // 1.4.16 (F3): the phone's row of chips, under the search, every chip a 44 px target.
          const chips = await page.locator(".explorar-chips button").evaluateAll((bs) => bs.map((b) => ({ texto: b.textContent, altura: b.getBoundingClientRect().height })))
          check(
            `${motor} ${largura}px: uma fila de quatro chips, todos com 44 px ou mais`,
            chips.length === 4 && chips.every((c) => c.altura >= 44),
            JSON.stringify(chips),
          )
          check(`${motor} ${largura}px: sem coluna do Explorar`, (await page.locator("nav.explorar-coluna").count()) === 0)
        }

        // 3. The phone (390 only, 1.4.13): Explore is its own tab, with no switch; the Marketplace is an entry of Tu.
        if (largura === 390) {
          check(`${motor} 390px: sem troca Explorar | Marketplace`, (await page.locator(".troca-explorar, [role=tablist][aria-label='Explorar ou Marketplace']").count()) === 0)
          const separadores = page.locator("nav.separadores")
          check(
            `${motor} 390px: cinco separadores, o segundo é Explorar`,
            JSON.stringify(await separadores.getByRole("button").evaluateAll((bs) => bs.map((b) => b.getAttribute("aria-label")))) ===
              JSON.stringify(["Comunidades", "Explorar", "Mensagens", "Amigos", "Tu"]),
          )
          await separadores.getByRole("button", { name: "Tu", exact: true }).click({ timeout: 10_000 })
          await page.locator(".menu-do-tu-lista").getByRole("button", { name: "Marketplace", exact: true }).click({ timeout: 10_000 })
          const noMarketplace = await page.getByRole("heading", { level: 1, name: "Marketplace" }).waitFor({ timeout: 10_000 }).then(() => true, () => false)
          check(`${motor} 390px: o Tu abre o Marketplace`, noMarketplace && (await page.locator(".explorar-cartao").count()) === 0)
          await page.locator(".ecra-empurrado").getByRole("button", { name: "Voltar", exact: true }).first().click({ timeout: 10_000 })
          check(`${motor} 390px: e Voltar regressa ao Tu`, await page.locator(".menu-do-tu-lista").waitFor({ timeout: 10_000 }).then(() => true, () => false))
          await separadores.getByRole("button", { name: "Explorar", exact: true }).click({ timeout: 10_000 })
          check(`${motor} 390px: e o separador Explorar volta ao Explorar`, await cartao(page).waitFor({ timeout: 15_000 }).then(() => true, () => false))
        }
      }
      // 1.4.16 (F3): the sort survives a reload of this device.
      await page.setViewportSize({ width: 1280, height: 800 })
      await wait(400)
      await abrirExplorar(page)
      await page.getByRole("radio", { name: "Mais membros", exact: true }).click({ timeout: 10_000 })
      await page.reload({ waitUntil: "domcontentloaded" })
      await entrarDeNovo(page)
      await abrirExplorar(page)
      check(`${motor}: "Mais membros" fica escolhida depois de recarregar`, (await ordemEscolhida(page)) === "Mais membros", await ordemEscolhida(page))

      // 1.4.16 (F4): the chunk cut, then let through.
      const ehOChunk = (url) => /\/assets\/Explorar-[\w-]+\.js(\?|$)/.test(url)
      // The PWA's service worker keeps the chunk (WebKit served it from there past the route):
      // without the worker and its caches the request goes to the network, where it is cut.
      await page.evaluate(async () => {
        for (const registo of (await navigator.serviceWorker?.getRegistrations?.()) ?? []) await registo.unregister()
        for (const chave of (await globalThis.caches?.keys?.()) ?? []) await caches.delete(chave)
      })
      let cortes = 0
      await page.route(ehOChunk, (rota) => {
        cortes += 1
        return rota.abort()
      })
      await page.reload({ waitUntil: "domcontentloaded" })
      await entrarDeNovo(page)
      await page.getByRole("button", { name: "Explorar comunidades", exact: true }).first().click({ timeout: 10_000 })
      const erro910 = await page.getByText(ERRO_910).first().waitFor({ timeout: 15_000 }).then(() => true, () => false)
      await page.screenshot({ path: join(CAPTURAS, `explore-${motor}-erro-910.png`) })
      await page.unroute(ehOChunk)
      if (cortes === 0 && !erro910) {
        // The engine took the chunk from its memory cache and never asked the network (seen on
        // WebKit): there was nothing to cut, so this engine cannot prove the case here.
        console.log(`  ..  ${motor}: o chunk veio da cache do motor, sem pedido à rede; o Erro 910 fica por provar neste motor`)
      } else {
        check(`${motor}: sem o chunk, o Explorar mostra o Erro 910 e não fica em branco`, erro910, `pedidos cortados: ${cortes}`)
        await page.getByRole("button", { name: "Recarregar", exact: true }).first().click({ timeout: 10_000 })
        await entrarDeNovo(page)
        await abrirExplorar(page)
        check(`${motor}: com o chunk solto, Recarregar abre o Explorar com os cartões`, await cartao(page).waitFor({ timeout: 30_000 }).then(() => true, () => false))
      }

      // 1.4.16 (F3), Chromium: a community this account founds and makes public is in "As tuas públicas".
      if (motor === "chromium") {
        await page.locator(".rail").getByRole("button", { name: "Comunidades", exact: true }).first().click({ timeout: 10_000 })
        await page.getByRole("button", { name: "Criar comunidade" }).first().click({ timeout: 10_000 })
        await page.locator("form.prompt input").first().fill("Forno")
        await page.locator("form.prompt button.primary").first().click()
        await page.locator(".channel-row").filter({ hasText: "Forno" }).first().waitFor({ timeout: 30_000 })
        await wait(1_000)
        await page.locator(".channel-row").filter({ hasText: "Forno" }).first().click({ button: "right" })
        await page.getByRole("menuitem", { name: "Propriedades" }).click({ timeout: 10_000 })
        let propriedades = page.getByRole("dialog", { name: "Propriedades da comunidade" })
        await propriedades.getByRole("tab", { name: "Convites", exact: true }).click({ timeout: 10_000 })
        await propriedades.getByRole("switch", { name: "Mostrar esta comunidade no Explorar" }).click({ timeout: 15_000 })
        const antesDePublicar = propriedades.getByRole("dialog", { name: "Antes de tornares esta comunidade pública" })
        await antesDePublicar.getByRole("checkbox", { name: "Percebo, e esta comunidade não tem conteúdo sexual." }).check({ timeout: 5_000 })
        await antesDePublicar.getByRole("button", { name: "Tornar pública", exact: true }).click()
        check("chromium: a comunidade Forno ficou pública", await propriedades.getByText(/^Pública no Explorar desde /).waitFor({ timeout: 30_000 }).then(() => true, () => false))
        await page.keyboard.press("Escape")
        await propriedades.waitFor({ state: "detached", timeout: 5_000 }).catch(() => {})
        await abrirExplorar(page)
        const linha = page.locator("nav.explorar-coluna").getByRole("button", { name: LINHA_DA_FORNO, exact: true })
        check("chromium: o Explorar mostra a Forno em As tuas públicas", await linha.waitFor({ timeout: 30_000 }).then(() => true, () => false))
        await page.screenshot({ path: join(CAPTURAS, "explore-chromium-as-tuas-1280.png") })
        await linha.click({ timeout: 10_000 }).catch(() => {})
        propriedades = page.getByRole("dialog", { name: "Propriedades da comunidade" })
        check(
          "chromium: a linha abre as Propriedades na aba Convites",
          (await propriedades.getByRole("tab", { name: "Convites", exact: true }).getAttribute("aria-selected", { timeout: 10_000 }).catch(() => null)) === "true",
        )
        await page.keyboard.press("Escape")
        await propriedades.waitFor({ state: "detached", timeout: 5_000 }).catch(() => {})
        // The two skins and Aurora, at 1280 and 390 px (captures for the slice report).
        for (const largura of [1280, 390]) {
          await page.setViewportSize({ width: largura, height: largura === 1280 ? 800 : 844 })
          await wait(400)
          await abrirExplorar(page)
          for (const tema of ["escuro", "claro", "aurora"]) {
            await page.evaluate((t) => {
              document.documentElement.dataset.theme = t
            }, tema)
            await wait(600)
            await page.screenshot({ path: join(CAPTURAS, `explore-f3-${tema}-${largura}.png`) })
          }
          if (largura === 390) {
            await page.locator(".explorar-chips").getByRole("button", { name: "As tuas", exact: true }).click({ timeout: 10_000 })
            check("chromium 390px: o chip As tuas mostra a Forno no lugar da grelha", await page.getByRole("button", { name: LINHA_DA_FORNO, exact: true }).waitFor({ timeout: 10_000 }).then(() => true, () => false))
            await page.screenshot({ path: join(CAPTURAS, "explore-f3-aurora-390-as-tuas.png") })
            await page.locator(".explorar-chips").getByRole("button", { name: "As tuas", exact: true }).click({ timeout: 10_000 })
          }
          await page.evaluate(() => {
            document.documentElement.dataset.theme = "escuro"
          })
        }
        await page.setViewportSize({ width: 1280, height: 800 })
        await wait(400)
      }
      check(`${motor}: nenhum erro na página`, erros.length === 0, erros.slice(0, 3).join(" | "))

      // 4. Two real tabs (Chromium).
      if (motor === "chromium") {
        await page.setViewportSize({ width: 1280, height: 800 })
        await wait(400)
        // 1.4.16 (F3): tab A picks "Novas"; tab B, after taking over, opens Explore on it.
        await abrirExplorar(page)
        await page.getByRole("radio", { name: "Novas", exact: true }).click({ timeout: 10_000 })
        const b = await contexto.newPage()
        await b.goto(APP, { waitUntil: "domcontentloaded" })
        check("chromium, dois separadores: o B espera", await b.getByText("Já tens o Orwell aberto noutro separador.").first().waitFor({ timeout: 30_000 }).then(() => true, () => false))
        await b.getByRole("button", { name: "Usar este separador", exact: true }).click({ timeout: 10_000 })
        await entrarDeNovo(b)
        await abrirExplorar(b)
        check("chromium, dois separadores: o B mostra a ordem que o A escolheu (Novas)", (await ordemEscolhida(b)) === "Novas", await ordemEscolhida(b))
        await cartao(b).click({ timeout: 30_000 })
        check("chromium, dois separadores: no B a comunidade já é minha (Abrir)", await b.locator(".explorar-folha").getByRole("button", { name: "Abrir", exact: true }).waitFor({ timeout: 15_000 }).then(() => true, () => false))
        check("chromium, dois separadores: o A deu a vez", await page.getByText("Já tens o Orwell aberto noutro separador.").first().waitFor({ timeout: 15_000 }).then(() => true, () => false))
        await b.close()
      }
      await contexto.close()
    } finally {
      await browser.close()
    }
  }
  console.log(`\nmotores que correram: ${correram.join(", ")}; de fora: ${MOTORES.filter((m) => !correram.includes(m)).join(", ") || "nenhum"}`)

  // ------------------------------------------------------------ Ana comes back
  await session.connect().catch(() => {})
  check(`a Ana, ao voltar, conta ${1 + correram.length} membros`, await until(() => session.membersOf(canal).length >= 1 + correram.length, 60_000), String(session.membersOf(canal).length))
} finally {
  ana?.session.disconnect()
  await srv.fechar()
}

process.exit(resumo() ? 0 : 1)
