/**
 * The camera in a group voice room (1.4.13), in real Chromium over the real SFU.
 *
 *   npm run build
 *   node scripts/e2e-camara-na-sala.mjs
 *   E2E_WEB_ANTIGA=<a built apps/web/dist of 1.4.12> node scripts/e2e-camara-na-sala.mjs   (Bruno on the old app)
 *
 * Ana and Bruno (fake camera and microphone) found and join a community and its voice room
 * "voz". Ana taps "Ligar câmara". Checked:
 *  1. Ana's sender: one video `outbound-rtp` at most 480 lines high, the encoding capped at
 *     600 kbit/s and 24 fps (`getParameters()`), and the measured send rate under 700 kbit/s.
 *  2. Bruno sees Ana's camera in her tile (a playing `<video>`), and still hears her.
 *  3. The tile has no full screen and no "Ver", and a tap does not put it on a stage.
 * With `E2E_WEB_ANTIGA`, Bruno runs that older web app at the same origin (the
 * `orwell-dist=antiga` cookie): it must not break (still in the call, no page error).
 * Local and disposable. Ports 8841 to 8843. Never production.
 */
import { chromium } from "playwright"
import { criarConta } from "./conta.mjs"
import { aceitarConvite, convidar } from "./convite.mjs"
import { abrirCanal, contasDoServidor, criarCanal, dentro, entrarNaVoz, verificador } from "./fase7-comum.mjs"
import { levantarServidor } from "./servidor-descartavel.mjs"

const ANTIGA = process.env.E2E_WEB_ANTIGA ?? null
const CANAL = "Oficina"
const { check, resumo } = verificador()
const dormir = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

const SONDA = () => {
  window.__pcs = []
  const Original = window.RTCPeerConnection
  window.RTCPeerConnection = function (...argumentos) {
    const pc = new Original(...argumentos)
    window.__pcs.push(pc)
    return pc
  }
  window.RTCPeerConnection.prototype = Original.prototype
  Object.setPrototypeOf(window.RTCPeerConnection, Original)
}

/** Ana's video sender: its encoding and its outbound stats. */
const EMISSOR = async () => {
  for (const pc of window.__pcs ?? []) {
    if (pc.connectionState === "closed") continue
    for (const emissor of pc.getSenders()) {
      if (emissor.track?.kind !== "video") continue
      const parametros = emissor.getParameters()
      let saida = null
      ;(await emissor.getStats()).forEach((r) => {
        if (r.type === "outbound-rtp") saida = { altura: r.frameHeight ?? 0, largura: r.frameWidth ?? 0, bytes: r.bytesSent ?? 0, fps: r.framesPerSecond ?? 0 }
      })
      return { codificacoes: parametros.encodings.map((e) => ({ maxBitrate: e.maxBitrate, maxFramerate: e.maxFramerate, scaleResolutionDownBy: e.scaleResolutionDownBy })), saida, agora: performance.now() }
    }
  }
  return null
}

async function abrirPessoa(srv, nome, { antiga = false } = {}) {
  const browser = await chromium.launch({
    headless: true,
    args: ["--use-fake-ui-for-media-stream", "--use-fake-device-for-media-stream", "--autoplay-policy=no-user-gesture-required"],
  })
  const ctx = await browser.newContext({ locale: "pt-PT", permissions: ["microphone", "camera"], viewport: { width: 1440, height: 900 } })
  if (antiga) await ctx.addCookies([{ name: "orwell-dist", value: "antiga", url: `http://${srv.NOME}` }])
  await ctx.addInitScript(SONDA)
  const page = await ctx.newPage()
  const erros = []
  page.on("pageerror", (e) => erros.push(String(e?.message ?? e)))
  await page.goto(srv.APP, { waitUntil: "domcontentloaded" })
  await criarConta(page, { nome, servidor: srv.NOME })
  await dentro(page)
  return { browser, page, erros, nome }
}

const srv = await levantarServidor({ frente: 8841, servidor: 8842, sfu: 8843, etiqueta: "camara-na-sala", ...(ANTIGA ? { distAntiga: ANTIGA } : {}) })
const pessoas = []
try {
  const ana = await abrirPessoa(srv, "Ana")
  pessoas.push(ana)
  const bruno = await abrirPessoa(srv, "Bruno", { antiga: ANTIGA !== null })
  pessoas.push(bruno)
  const [, endBruno] = contasDoServidor(srv.base)
  await criarCanal(ana.page, CANAL)
  check("a Ana convida o Bruno", await convidar(ana.page, CANAL, endBruno))
  check("o Bruno entra na comunidade", await aceitarConvite(bruno.page, CANAL, { espera: 60_000 }))
  for (const p of [ana, bruno]) {
    await p.page.keyboard.press("Escape").catch(() => {})
    await abrirCanal(p.page, CANAL)
    check(`${p.nome} entra em "voz"`, await entrarNaVoz(p.page))
    await p.page.locator(".call-barra").waitFor({ timeout: 30_000 })
  }
  await dormir(3000)

  const botao = ana.page.locator(".call-barra").getByRole("button", { name: "Ligar câmara", exact: true })
  check('a barra da sala tem "Ligar câmara"', await botao.isVisible().catch(() => false))
  await botao.click()
  const propria = await ana.page.locator(".call-people .call-chip-camara").first().waitFor({ timeout: 30_000 }).then(() => true, () => false)
  check("a Ana vê a própria câmara no seu cartão", propria)

  // 1. The sender, measured over 6 s after the encoder settles.
  await dormir(6000)
  const a = await ana.page.evaluate(EMISSOR)
  await dormir(6000)
  const b = await ana.page.evaluate(EMISSOR)
  check("há um emissor de vídeo", a !== null && b !== null)
  if (a && b) {
    const kbps = ((b.saida.bytes - a.saida.bytes) * 8) / ((b.agora - a.agora) / 1000) / 1000
    const [cod] = b.codificacoes
    check("a codificação tem o tecto de 600 kbit/s e 24 fps", cod?.maxBitrate === 600000 && cod?.maxFramerate === 24, JSON.stringify(b.codificacoes))
    check("a imagem que sai tem no máximo 480 linhas e 854 colunas", b.saida.altura > 0 && b.saida.altura <= 480 && b.saida.largura <= 854, JSON.stringify(b.saida))
    check("o débito medido fica abaixo de 700 kbit/s", kbps > 0 && kbps < 700, `${Math.round(kbps)} kbit/s`)
  }

  // 2. Bruno sees Ana's camera.
  const deAna = bruno.page.locator(".call-people .call-person").filter({ hasText: "Ana" }).first()
  const viu = await deAna
    .locator("video.call-chip-camara")
    .first()
    .waitFor({ timeout: 30_000 })
    .then(() => true, () => false)
  const aTocar = viu && (await bruno.page.waitForFunction(() => [...document.querySelectorAll(".call-people video.call-chip-camara")].some((v) => v.videoWidth > 0), null, { timeout: 30_000 }).then(() => true, () => false))
  check(`o Bruno${ANTIGA ? " (app antiga)" : ""} vê a câmara da Ana`, aTocar)
  check(`o Bruno${ANTIGA ? " (app antiga)" : ""} continua na chamada`, await bruno.page.locator(".call-barra").isVisible().catch(() => false))

  // 3. Small tiles: no full screen, no "Ver", no stage on a tap.
  if (!ANTIGA) {
    check("o cartão da câmara não tem ecrã inteiro nem Ver", (await deAna.getByRole("button", { name: /ecrã inteiro|^Ver/i }).count()) === 0)
    await deAna.click({ position: { x: 20, y: 20 } }).catch(() => {})
    await dormir(800)
    check("tocar no cartão não abre um palco", (await bruno.page.locator(".call-corpo.com-foco").count()) === 0 && (await bruno.page.evaluate(() => document.fullscreenElement === null)))
  }
  await ana.page.screenshot({ path: "capturas/camara-na-sala-ana.png" })
  await bruno.page.screenshot({ path: "capturas/camara-na-sala-bruno.png" })
  for (const p of pessoas) check(`${p.nome}: nenhum erro na página`, p.erros.length === 0, p.erros.slice(0, 2).join(" | "))
} finally {
  for (const p of pessoas) await p.browser.close().catch(() => {})
  await srv.fechar()
}
process.exit(resumo() ? 0 : 1)
