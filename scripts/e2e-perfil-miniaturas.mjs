/**
 * Profile tiles, end to end, in a real browser (1.4.12: on a
 * person's Posts tab some tiles showed only the caption on a dark card, no
 * thumbnail).
 *
 *   node scripts/e2e-perfil-miniaturas.mjs     (needs `npm run build` first)
 *
 * Ana and Bruno, friends by link. Ana posts a small photo, a large photo (over
 * the 48 KB page cut), and a video recorded in her browser (its poster made
 * from the video). Bruno opens her page: live, after a reload (the posts then
 * come from his vault, posters as `{ ref }`), at 1280 px and at 390 px. Every
 * media tile must show its thumbnail; the caption-only card must never appear.
 *
 * ALL LOCAL AND ALL DISPOSABLE, in the mold of `e2e-video-mural.mjs`.
 */
import { spawn } from "node:child_process"
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs"
import http from "node:http"
import net from "node:net"
import { tmpdir } from "node:os"
import { extname, join, normalize } from "node:path"
import { fileURLToPath } from "node:url"
import { chromium } from "playwright"
import { criarConta } from "./conta.mjs"

const RAIZ = fileURLToPath(new URL("..", import.meta.url))
const DIST = join(RAIZ, "apps/web/dist")
const SERVIDOR_JS = join(RAIZ, "apps/server/dist/main.js")
const CAPTURAS = join(RAIZ, "capturas")
const PORTA_DA_FRENTE = 8541
const PORTA_DO_SERVIDOR = 8542
const NOME = `localhost:${PORTA_DA_FRENTE}`
const APP = `http://${NOME}/app/?lingua=pt`
const FRASE = "frase-de-verificacao-2026"

const results = []
function check(nome, ok, detalhe = "") {
  results.push(Boolean(ok))
  console.log(`${ok ? "  ok  " : " FALHA"} ${nome}${detalhe ? `  (${detalhe})` : ""}`)
}

for (const [o_que, caminho] of [["a web construída", join(DIST, "index.html")], ["o servidor construído", SERVIDOR_JS]]) {
  if (!existsSync(caminho)) {
    console.error(`Falta ${o_que}: ${caminho}. Corre \`npm run build\` primeiro.`)
    process.exit(2)
  }
}

async function portaLivre(porta) {
  return new Promise((resolve) => {
    const sonda = net.createServer()
    sonda.once("error", () => resolve(false))
    sonda.once("listening", () => sonda.close(() => resolve(true)))
    sonda.listen(porta, "127.0.0.1")
  })
}
for (const porta of [PORTA_DA_FRENTE, PORTA_DO_SERVIDOR]) {
  if (!(await portaLivre(porta))) {
    console.error(`A porta ${porta} já tem dono. Este guião não mata processos de ninguém: liberta-a e volta a correr.`)
    process.exit(2)
  }
}

// --- the homeserver, disposable -----------------------------------------------
const dados = mkdtempSync(join(tmpdir(), "orwell-e2e-perfil-capas-"))
const servidor = spawn(process.execPath, [SERVIDOR_JS], {
  env: {
    ...process.env,
    ENCLAVE_DATA_DIR: dados,
    ENCLAVE_SERVER_NAME: NOME,
    ENCLAVE_BIND_HOST: "127.0.0.1",
    ENCLAVE_BIND_PORT: String(PORTA_DO_SERVIDOR),
    ENCLAVE_COMMUNITY_MODE: "false",
  },
  stdio: ["ignore", "pipe", "pipe"],
})
let registoDoServidor = ""
servidor.stdout.on("data", (bocado) => (registoDoServidor += bocado))
servidor.stderr.on("data", (bocado) => (registoDoServidor += bocado))

// --- The frontend that acts as Caddy. ----------------------------------------
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml", ".ico": "image/x-icon", ".woff2": "font/woff2", ".map": "application/json", ".wasm": "application/wasm" }
const frente = http.createServer((pedido, resposta) => {
  const caminho = (pedido.url ?? "/").split("?")[0]
  if (caminho.startsWith("/app")) {
    const relativo = normalize(decodeURIComponent(caminho.slice("/app".length))).replace(/^(\.\.[/\\])+/, "")
    let ficheiro = join(DIST, relativo)
    if (!ficheiro.startsWith(DIST) || !existsSync(ficheiro) || statSync(ficheiro).isDirectory()) ficheiro = join(DIST, "index.html")
    resposta.writeHead(200, { "content-type": TIPOS[extname(ficheiro)] ?? "application/octet-stream", "cache-control": "no-cache" })
    resposta.end(readFileSync(ficheiro))
    return
  }
  const adiante = http.request({ host: "127.0.0.1", port: PORTA_DO_SERVIDOR, path: pedido.url, method: pedido.method, headers: pedido.headers }, (vinda) => {
    resposta.writeHead(vinda.statusCode ?? 502, vinda.headers)
    vinda.pipe(resposta)
  })
  adiante.on("error", () => {
    resposta.writeHead(502)
    resposta.end()
  })
  pedido.pipe(adiante)
})
frente.on("upgrade", (pedido, socket, cabeca) => {
  const destino = net.connect(PORTA_DO_SERVIDOR, "127.0.0.1", () => {
    const linhas = [`${pedido.method} ${pedido.url} HTTP/${pedido.httpVersion}`]
    for (let i = 0; i < pedido.rawHeaders.length; i += 2) linhas.push(`${pedido.rawHeaders[i]}: ${pedido.rawHeaders[i + 1]}`)
    destino.write(`${linhas.join("\r\n")}\r\n\r\n`)
    if (cabeca.length) destino.write(cabeca)
    socket.pipe(destino).pipe(socket)
  })
  destino.on("error", () => socket.destroy())
  socket.on("error", () => destino.destroy())
})
await new Promise((resolve) => frente.listen(PORTA_DA_FRENTE, "127.0.0.1", resolve))

async function servidorDePe() {
  for (let volta = 0; volta < 60; volta++) {
    const ok = await new Promise((resolve) => {
      const sonda = net.connect(PORTA_DO_SERVIDOR, "127.0.0.1", () => {
        sonda.destroy()
        resolve(true)
      })
      sonda.on("error", () => resolve(false))
    })
    if (ok) return true
    await new Promise((resolve) => setTimeout(resolve, 250))
  }
  return false
}

let browser
async function arrumar(codigoDeSaida) {
  await browser?.close().catch(() => {})
  frente.close()
  servidor.kill()
  rmSync(dados, { recursive: true, force: true })
  process.exit(codigoDeSaida)
}

if (!(await servidorDePe())) {
  console.error("O homeserver não arrancou:\n" + registoDoServidor.slice(-2000))
  await arrumar(2)
}

const dentro = (page) => page.getByRole("button", { name: "Configurações" }).first().waitFor({ timeout: 90_000 })
const ANA = "Ana"
const BRUNO = "Bruno"
const espera = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

async function ate(condicao, ms = 60_000, passo = 500) {
  const limite = Date.now() + ms
  while (Date.now() < limite) {
    if (await condicao().catch(() => false)) return true
    await espera(passo)
  }
  return false
}

async function separador(page, nome) {
  await page.getByRole("button", { name: "Amigos", exact: true }).first().click()
  await page.locator(".people-destination").waitFor({ timeout: 15_000 })
  await page.locator(".people-tabs").getByRole("button", { name: nome }).click()
}

async function semRolagemHorizontal(page) {
  return page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1)
}


const ESTADO_DOS_LADRILHOS = () => {
  const ladrilhos = [...document.querySelectorAll(".pagina-da-pessoa .filas-do-perfil .post-tile:not(.post-tile-texto)")]
  return {
    total: ladrilhos.length,
    comImagem: ladrilhos.filter((l) => l.querySelector(":scope > img")?.getAttribute("src")).length,
    soLegenda: ladrilhos.filter((l) => l.querySelector(".post-tile-sem-imagem")).length,
    aCarregar: ladrilhos.filter((l) => l.querySelector(".post-tile-a-carregar")).length,
    noutroAparelho: ladrilhos.filter((l) => l.querySelector(".post-tile-noutro-aparelho")).length,
    videoSemMiniatura: ladrilhos.filter((l) => l.querySelector(".post-tile-sem-miniatura")).length,
    textos: ladrilhos.map((l) => (l.innerText || "").replace(/\s+/g, " ").slice(0, 40)),
  }
}

async function abrirPaginaDaAna(page) {
  await separador(page, "Todos")
  await page.locator(".people-scroll .person-row", { hasText: ANA }).locator(".person-name-link").click()
  const pagina = page.locator(".pagina-da-pessoa")
  await pagina.waitFor({ timeout: 15_000 })
  await pagina.getByRole("tab", { name: /Publicações/ }).click().catch(() => {})
  return pagina
}

async function medir(page, rotulo, esperados) {
  let estado = null
  await ate(async () => {
    estado = await page.evaluate(ESTADO_DOS_LADRILHOS)
    return estado.total >= esperados && estado.comImagem === estado.total
  }, 45_000, 1_000)
  console.log(`  [${rotulo}] ${JSON.stringify(estado)}`)
  check(`${rotulo}: os ${esperados} ladrilhos de media estão lá`, (estado?.total ?? 0) >= esperados)
  check(`${rotulo}: nenhum ladrilho só com a legenda`, (estado?.soLegenda ?? 1) === 0)
  check(`${rotulo}: cada ladrilho mostra a miniatura`, estado !== null && estado.comImagem === estado.total)
  return estado
}

/** A picture drawn in Ana's page, as a file: PNG small, or JPEG with noise (big). */
async function imagem(page, { largura, altura, tipo, ruido, texto }) {
  const base64 = await page.evaluate(async ({ largura, altura, tipo, ruido, texto }) => {
    const canvas = document.createElement("canvas")
    canvas.width = largura
    canvas.height = altura
    const c = canvas.getContext("2d")
    c.fillStyle = "#2a5d8f"
    c.fillRect(0, 0, largura, altura)
    if (ruido) {
      const dados = c.getImageData(0, 0, largura, altura)
      for (let i = 0; i < dados.data.length; i += 4) {
        dados.data[i] = Math.random() * 255
        dados.data[i + 1] = Math.random() * 255
        dados.data[i + 2] = Math.random() * 255
      }
      c.putImageData(dados, 0, 0)
    }
    c.fillStyle = "#fff"
    c.font = `bold ${Math.round(altura / 6)}px sans-serif`
    c.fillText(texto, 20, altura / 2)
    const blob = await new Promise((r) => canvas.toBlob(r, tipo, 0.92))
    const bytes = new Uint8Array(await blob.arrayBuffer())
    let s = ""
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(s)
  }, { largura, altura, tipo, ruido, texto })
  return Buffer.from(base64, "base64")
}

async function publicar(page, { ficheiro, video = false, legenda }) {
  await page.getByRole("button", { name: "Feed", exact: true }).first().click()
  const editor = page.locator(".composer-card [contenteditable]").first()
  await editor.waitFor({ timeout: 15_000 })
  await editor.click()
  const seletor = video ? 'input[type="file"][accept="video/mp4,video/webm,video/quicktime"]' : 'input[type="file"][accept="image/png,image/jpeg,image/webp,image/gif"]'
  await page.locator(seletor).first().setInputFiles(ficheiro)
  if (video) await page.locator(".draft-video img").waitFor({ timeout: 30_000 })
  else await espera(1_500)
  await editor.click()
  await editor.fill(legenda)
  await page.getByRole("button", { name: "Publicar" }).first().click()
  await ate(async () => (await page.locator(".card.post", { hasText: legenda }).count()) > 0 && !(await page.locator(".envio-do-video").count()), 90_000)
}

try {
  browser = await chromium.launch({ headless: true })
  const CONTEXTO = { locale: "pt-PT", viewport: { width: 1280, height: 800 } }

  const ctxA = await browser.newContext(CONTEXTO)
  const a = await ctxA.newPage()
  await a.goto(APP, { waitUntil: "domcontentloaded" })
  await criarConta(a, { nome: ANA, frase: FRASE, servidor: NOME })
  await dentro(a)

  const ctxB = await browser.newContext(CONTEXTO)
  const b = await ctxB.newPage()
  await b.goto(APP, { waitUntil: "domcontentloaded" })
  await criarConta(b, { nome: BRUNO, frase: FRASE, servidor: NOME, memorizar: true })
  await dentro(b)

  await separador(a, "Encontrar")
  const linkDaAna = await a.getByLabel("O teu link de amizade", { exact: true }).inputValue()
  await separador(b, "Encontrar")
  await b.getByLabel("Cola um link ou endereço").fill(linkDaAna)
  await b.getByRole("button", { name: "Abrir perfil" }).click()
  const folha = b.locator(".person-profile")
  await folha.waitFor({ timeout: 15_000 })
  await folha.getByRole("button", { name: "Pedir amizade" }).click()
  await folha.getByRole("status").filter({ hasText: "Pedido enviado" }).waitFor({ timeout: 30_000 })
  await b.keyboard.press("Escape")
  await separador(a, "Recebidos")
  check("o pedido de amizade chega à Ana", await ate(async () => a.getByRole("button", { name: "Aceitar" }).isVisible(), 60_000))
  await a.getByRole("button", { name: "Aceitar" }).click()
  check(
    "o Bruno vê a Ana na lista de amigos",
    await ate(async () => {
      await separador(b, "Todos")
      return b.locator(".people-scroll .person-row", { hasText: ANA }).isVisible()
    }, 90_000, 2_000),
  )
  await espera(4_000)

  // --- Ana posts: a small photo, a large photo, a video ---------------------
  const pasta = mkdtempSync(join(tmpdir(), "orwell-e2e-perfil-capas-ficheiros-"))
  const pequena = join(pasta, "pequena.png")
  writeFileSync(pequena, await imagem(a, { largura: 400, altura: 300, tipo: "image/png", ruido: false, texto: "pequena" }))
  const grande = join(pasta, "grande.jpg")
  const bytesGrande = await imagem(a, { largura: 2400, altura: 1600, tipo: "image/jpeg", ruido: true, texto: "grande" })
  writeFileSync(grande, bytesGrande)
  check("a foto grande passa o corte de 48 KB", bytesGrande.length > 200_000, `${Math.round(bytesGrande.length / 1024)} KB`)
  const videoB64 = await a.evaluate(async () => {
    const canvas = document.createElement("canvas")
    canvas.width = 640
    canvas.height = 360
    const c = canvas.getContext("2d")
    const gravador = new MediaRecorder(canvas.captureStream(30), { mimeType: "video/webm;codecs=vp8", videoBitsPerSecond: 2_000_000 })
    const bocados = []
    gravador.ondataavailable = (e) => bocados.push(e.data)
    gravador.start(250)
    const inicio = performance.now()
    await new Promise((acabar) => {
      const desenhar = () => {
        const t = (performance.now() - inicio) / 1000
        c.fillStyle = `hsl(${(t * 120) % 360} 60% 35%)`
        c.fillRect(0, 0, 640, 360)
        c.fillStyle = "#fff"
        c.font = "bold 56px sans-serif"
        c.fillText(`Orwell Arca ${t.toFixed(1)}`, 40, 200)
        if (t < 2.5) requestAnimationFrame(desenhar)
        else acabar()
      }
      desenhar()
    })
    const parou = new Promise((acabar) => (gravador.onstop = acabar))
    gravador.stop()
    await parou
    const bytes = new Uint8Array(await new Blob(bocados, { type: "video/webm" }).arrayBuffer())
    let s = ""
    for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
    return btoa(s)
  })
  const video = join(pasta, "arca.webm")
  writeFileSync(video, Buffer.from(videoB64, "base64"))

  await publicar(a, { ficheiro: pequena, legenda: "Foto pequena" })
  await publicar(a, { ficheiro: grande, legenda: "Foto grande" })
  await publicar(a, { ficheiro: video, video: true, legenda: "Orwell Arca 1.0" })
  const ESPERADOS = 3

  // --- Bruno: live, then after a reload, wide and on the phone ---------------
  await b.getByRole("button", { name: "Feed", exact: true }).first().click()
  await ate(async () => (await b.locator(".card.post", { hasText: "Orwell Arca 1.0" }).count()) > 0, 90_000)
  await abrirPaginaDaAna(b)
  await medir(b, "ao vivo, 1280 px", ESPERADOS)
  mkdirSync(CAPTURAS, { recursive: true })
  await b.screenshot({ path: join(CAPTURAS, "perfil-miniaturas-ao-vivo-1280.png") })

  await b.reload({ waitUntil: "domcontentloaded" })
  await dentro(b)
  await espera(3_000)
  await abrirPaginaDaAna(b)
  await medir(b, "depois de recarregar, 1280 px", ESPERADOS)
  await b.screenshot({ path: join(CAPTURAS, "perfil-miniaturas-recarregado-1280.png") })

  await b.setViewportSize({ width: 390, height: 844 })
  await espera(800)
  await medir(b, "depois de recarregar, 390 px", ESPERADOS)
  check("a 390 px nada rola na horizontal", await semRolagemHorizontal(b))
  await b.screenshot({ path: join(CAPTURAS, "perfil-miniaturas-recarregado-390.png"), fullPage: false })
  rmSync(pasta, { recursive: true, force: true })
} catch (erro) {
  check("o guião chegou ao fim", false, String(erro?.message ?? erro).split("\n").slice(0, 4).join(" | "))
}

console.log("")
const passaram = results.filter(Boolean).length
console.log(`${passaram}/${results.length} verificações passaram`)
await arrumar(passaram === results.length ? 0 : 1)
