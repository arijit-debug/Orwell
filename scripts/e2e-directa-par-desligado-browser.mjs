/**
 * Erro 612 in a real browser (1.4.14): a direct to a friend who is offline, from a
 * device that lost the conversation.
 *
 *   npm run build
 *   node scripts/e2e-directa-par-desligado-browser.mjs [folder for the screenshots]
 *
 * Two passes, a computer (1280 px) and a phone (390 px, touch). In each one:
 *
 *  1. Ana and Carla are friends, and their direct is in use (Ana founded it).
 *  2. Carla closes the app. Ana's device loses the direct (the bridge call behind
 *     "Sair só deste aparelho"), as after a restored vault, and Ana opens the app again.
 *  3. With Carla offline, Ana opens the direct and writes. Until 1.4.13 this was
 *     "Erro 612". Now the conversation opens, and the message shows as any message
 *     not yet delivered: the clock in the margin, no words about waiting, nothing red.
 *  4. Carla opens the app. Ana's message is delivered, and Carla reads it.
 *
 * With `E2E_WEB_ANTIGA=<a built apps/web/dist of an older version>`, a third pass
 * runs with Carla on that web against this server: an old client still seats Ana.
 *
 * ALL LOCAL AND DISPOSABLE: ports 8786 and 8787, 127.0.0.1 only, the database in a
 * temporary folder deleted at the end. It takes no target.
 */
import { mkdirSync } from "node:fs"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { chromium } from "playwright"
import { FRASE } from "./ambiente.mjs"
import { criarConta } from "./conta.mjs"
import { abrirDirecta, aceitarAmizade, ate, contasDoServidor, dentro, dizer, espera, ouviu, pedirAmizade, perfilDe, verificador } from "./fase7-comum.mjs"
import { levantarServidor } from "./servidor-descartavel.mjs"

const CAPTURAS = resolve(process.argv[2] ?? join(tmpdir(), "orwell-erro-612-capturas"))
mkdirSync(CAPTURAS, { recursive: true })
const ANTIGA = process.env.E2E_WEB_ANTIGA ? resolve(process.env.E2E_WEB_ANTIGA) : null

const { check, resumo } = verificador()
const srv = await levantarServidor({ frente: 8786, servidor: 8787, etiqueta: "erro-612-browser", ...(ANTIGA ? { distAntiga: ANTIGA } : {}) })
const browser = await chromium.launch({ headless: true })
const registo = []

const COMPUTADOR = { viewport: { width: 1280, height: 800 } }
const TELEMOVEL = { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true }

async function contexto(nome, extra = COMPUTADOR, { antiga = false } = {}) {
  const ctx = await browser.newContext({ locale: "pt-PT", acceptDownloads: true, ...extra })
  // The front serves the older web to a browser with this cookie (`servidor-descartavel.mjs`).
  if (antiga) await ctx.addCookies([{ name: "orwell-dist", value: "antiga", url: `http://${srv.NOME}/` }])
  ctx.on("page", (page) => {
    page.on("pageerror", (erro) => registo.push(`${nome} PAGEERROR ${erro.message}`))
  })
  return ctx
}

async function abrirApp(ctx) {
  const page = await ctx.newPage()
  await page.goto(srv.APP, { waitUntil: "domcontentloaded" })
  return page
}

/** Open the app again in a browser that has the account: the password, then the app. */
async function voltar(ctx, aberta = null) {
  const page = aberta ?? (await abrirApp(ctx))
  if (aberta) await page.reload({ waitUntil: "domcontentloaded" })
  const campo = page.locator('input[type="password"]').first()
  const app = page.getByRole("button", { name: "Configurações", exact: true }).or(page.locator(".separadores")).first()
  await campo.or(app).first().waitFor({ timeout: 60_000 })
  if (await campo.count()) {
    await campo.fill(FRASE)
    await page.getByRole("button", { name: "Entrar", exact: true }).click()
  }
  await dentro(page).catch(async (erro) => {
    await page.screenshot({ path: join(CAPTURAS, `falhou-a-voltar-${Date.now()}.png`) })
    throw erro
  })
  return page
}

/**
 * Lose the direct on this device, from inside the page: the bridge call behind
 * "Sair só deste aparelho" (`bridge.channels.forget`), found on the app's own
 * React tree. The interface offers it only after a failed leave; the effect on the
 * device is the same as a restored vault: the account founded the direct, and the
 * device has no group for it.
 */
async function esquecerADirecta(par) {
  let ponte = null
  for (const el of document.querySelectorAll("*")) {
    const chave = Object.keys(el).find((k) => k.startsWith("__reactFiber$"))
    for (let fibra = chave ? el[chave] : null; fibra && !ponte; fibra = fibra.return) {
      const candidata = fibra.memoizedProps?.bridge
      if (candidata?.channels?.forget && candidata?.social?.openDirect) ponte = candidata
    }
    if (ponte) break
  }
  if (!ponte) return "sem ponte"
  const directa = await ponte.social.openDirect(par)
  await ponte.channels.forget(directa)
  return directa
}

/** What the timeline shows of one of our own messages, read from the page. */
const estadoDe = (page, frase) =>
  page.evaluate((texto) => {
    const artigos = [...document.querySelectorAll("article.message")].filter((a) => a.querySelector("p")?.textContent === texto || a.textContent.includes(texto))
    const artigo = artigos.at(-1)
    if (!artigo) return null
    const margem = artigo.querySelector(".message-gutter")
    return {
      classes: artigo.className,
      texto: artigo.innerText.replace(/\s+/g, " ").trim(),
      marca: margem?.textContent ?? "",
      rotulo: margem?.getAttribute("aria-label") ?? "",
      opacidade: getComputedStyle(artigo).opacity,
      nota: artigo.querySelector(".outbox-espera")?.textContent ?? null,
    }
  }, frase)

const avisosVermelhos = (page) => page.locator(".toast.error").allInnerTexts().catch(() => [])
const PALAVRAS_DE_ESPERA = /à espera|waiting|outra pessoa|other person|612/i

async function passo(rotulo, aparelho, { carlaAntiga = false } = {}) {
  console.log(`\n=== ${rotulo}`)
  const antes = contasDoServidor(srv.base).length

  // 1. Friends, and a direct in use that Ana founded.
  const ctxAna = await contexto(`ana-${rotulo}`, aparelho)
  let novo = await abrirApp(ctxAna)
  await criarConta(novo, { nome: "Ana", frase: FRASE, servidor: srv.NOME, canalOficial: false })
  await dentro(novo)
  const ctxCarla = await contexto(`carla-${rotulo}`, COMPUTADOR, { antiga: carlaAntiga })
  let carla = await abrirApp(ctxCarla)
  await criarConta(carla, { nome: "Carla", frase: FRASE, servidor: srv.NOME, canalOficial: false })
  await dentro(carla)
  const [, moradaDaCarla] = contasDoServidor(srv.base).slice(antes)
  await pedirAmizade(novo, moradaDaCarla)
  check(`[${rotulo}] a Carla aceita a amizade da Ana`, (await aceitarAmizade(carla)) >= 0)
  await abrirDirecta(novo)
  await dizer(novo, "olá Carla")
  await abrirDirecta(carla)
  check(`[${rotulo}] a directa está em uso: a Carla lê a primeira mensagem`, (await ouviu(carla, "olá Carla")) >= 0)

  // 2. Carla leaves, and Ana's device loses the direct. Then Ana opens the app again.
  await carla.close()
  await espera(1_500)
  const esquecida = await novo.evaluate(esquecerADirecta, moradaDaCarla)
  check(`[${rotulo}] o aparelho da Ana perde a directa (o mesmo que "Sair só deste aparelho")`, typeof esquecida === "string" && esquecida.startsWith("!"), String(esquecida))
  novo = await voltar(ctxAna, novo)

  // 3. Carla offline: the direct opens, and what Ana writes is a message not yet delivered.
  // The entry transition takes the pointer for a moment after the password: wait until the app takes a click.
  await novo.getByRole("button", { name: "Amigos", exact: true }).first().click({ trial: true, timeout: 30_000 })
  const folha = await perfilDe(novo, moradaDaCarla)
  await folha.getByRole("button", { name: "Mensagem", exact: true }).click()
  const caixa = novo.locator('textarea:is([placeholder="Escreve uma mensagem"], [aria-label="Escreve uma mensagem"])')
  const abriu = await caixa.waitFor({ timeout: 60_000 }).then(() => true, () => false)
  check(`[${rotulo}] com a Carla desligada, a directa abre`, abriu, (await avisosVermelhos(novo)).join(" / "))
  if (!abriu) {
    await novo.screenshot({ path: join(CAPTURAS, `${rotulo}-falhou-a-abrir.png`) })
    return
  }
  check(`[${rotulo}] sem aviso de erro ao abrir`, (await avisosVermelhos(novo)).length === 0, (await avisosVermelhos(novo)).join(" / "))
  await dizer(novo, "estás aí?")
  await ate(async () => (await estadoDe(novo, "estás aí?")) !== null, 15_000)
  // Long enough for a send that would fail to fail.
  await espera(6_000)
  const pendente = await estadoDe(novo, "estás aí?")
  check(`[${rotulo}] este aparelho perdeu a directa: a mensagem fica por entregar`, pendente?.classes === "message outbox waiting", JSON.stringify(pendente))
  check(`[${rotulo}] com o relógio de uma mensagem por entregar`, pendente?.marca === "◷" && pendente?.rotulo === "a enviar" && Number(pendente?.opacidade) < 1, JSON.stringify(pendente))
  check(`[${rotulo}] sem rótulo nem frase sobre esperar pela outra pessoa`, pendente !== null && pendente.nota === null && !PALAVRAS_DE_ESPERA.test(pendente.texto), pendente?.texto ?? "")
  check(`[${rotulo}] e a página inteira não fala de esperar pela outra pessoa`, !/à espera d[ae] (que a )?outra pessoa|waiting for the other person|Erro 612/i.test(await novo.locator("body").innerText()))
  check(`[${rotulo}] sem aviso vermelho`, (await avisosVermelhos(novo)).length === 0 && (await novo.locator(".message.outbox.failed").count()) === 0, (await avisosVermelhos(novo)).join(" / "))
  check(`[${rotulo}] sem rolagem horizontal`, await novo.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1))
  await novo.screenshot({ path: join(CAPTURAS, `${rotulo}-1-por-entregar.png`) })

  // 4. Carla opens the app: the message is delivered.
  const quando = Date.now()
  carla = await voltar(ctxCarla)
  const entregue = await ate(async () => {
    const agora = await estadoDe(novo, "estás aí?")
    return agora !== null && !agora.classes.includes("outbox")
  }, 60_000)
  check(`[${rotulo}] quando a Carla liga, a mensagem é entregue`, entregue >= 0, `${Date.now() - quando} ms depois de a Carla abrir a app`)
  await abrirDirecta(carla)
  check(`[${rotulo}] e a Carla lê-a`, (await ouviu(carla, "estás aí?", 30_000)) >= 0)
  check(`[${rotulo}] sem aviso vermelho no fim`, (await avisosVermelhos(novo)).length === 0, (await avisosVermelhos(novo)).join(" / "))
  await novo.screenshot({ path: join(CAPTURAS, `${rotulo}-2-entregue.png`) })
  await carla.screenshot({ path: join(CAPTURAS, `${rotulo}-3-carla-leu.png`) })
  await ctxAna.close()
  await ctxCarla.close()
}

try {
  await passo("computador-1280", COMPUTADOR)
  await passo("telemovel-390", TELEMOVEL)
  if (ANTIGA) await passo("carla-na-web-antiga", COMPUTADOR, { carlaAntiga: true })
} catch (erro) {
  check("o guião correu até ao fim", false, String(erro?.stack ?? erro).slice(0, 600))
  let n = 0
  for (const ctx of browser.contexts()) for (const page of ctx.pages()) await page.screenshot({ path: join(CAPTURAS, `falhou-${++n}.png`) }).catch(() => {})
} finally {
  for (const linha of registo.slice(-20)) console.log(linha)
  await browser.close().catch(() => {})
  await srv.fechar?.()
}
console.log(`\ncapturas: ${CAPTURAS}`)
process.exit(resumo() ? 0 : 1)
