/**
 * The invite link, end to end, in a real browser.
 *
 *   node scripts/e2e-convite-link.mjs          (needs `npm run build` first)
 *
 * What it proves: account A forges an https link; a CLEAN browser opens it, sees the gate with the invite line, creates an account with the ticked box "Entrar na comunidade deste convite" (1.4.16: the yes is given there, so no second prompt), and the channel opens. An account that already existed still gets the prompt. And above all, what DOES NOT happen along the way: the invite code never appears in any HTTP request, in any WebSocket frame, or in the address bar after startup.
 *
 * ALL LOCAL AND ALL DISPOSABLE, on purpose. This script does not use the development server on 8452 or `.dev-data`: it spins up its own homeserver, with a database in a temp folder it deletes on exit, and refuses to run if the port is in use. It takes no target argument or env var: no way to point it at production.
 *
 * Why a server up front. In production the same host serves the app (`/app/`, via `index.html`) and the homeserver (`/_enclave/`), and THAT is what makes the link work: the link's host is the homeserver of the forger. In development they are two (Vite on 5173, server on 8452) and the link would point to a place that doesn't serve the app. The front end here acts like Caddy: files from `apps/web/dist` on `/app/`, everything else to the homeserver, and an access log like what a proxy would keep, which is one of the things we inspect at the end.
 */
import { spawn } from "node:child_process"
import { createHash } from "node:crypto"
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync } from "node:fs"
import http from "node:http"
import net from "node:net"
import { tmpdir } from "node:os"
import { extname, join, normalize } from "node:path"
import { fileURLToPath } from "node:url"
import { eCodigoDoConvite, formatShortInviteLink, parseShortInviteLink } from "@enclave/client-core"
import { chromium } from "playwright"
import { criarConta } from "./conta.mjs"

const RAIZ = fileURLToPath(new URL("..", import.meta.url))
const DIST = join(RAIZ, "apps/web/dist")
const SERVIDOR_JS = join(RAIZ, "apps/server/dist/main.js")
const PORTA_DA_FRENTE = 8472
const PORTA_DO_SERVIDOR = 8473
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
const dados = mkdtempSync(join(tmpdir(), "orwell-e2e-convite-link-"))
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
/** The access log: the method and target of the request, as a proxy would record them. */
const acessos = []

const frente = http.createServer((pedido, resposta) => {
  acessos.push(`${pedido.method} ${pedido.url}`)
  const caminho = (pedido.url ?? "/").split("?")[0]
  // Caddy's `redir @curta /app/c 302` (infra/Caddyfile): the short link `/c#…` opens the app at `/app/c`.
  if (caminho === "/c" || caminho === "/c/") {
    resposta.writeHead(302, { location: "/app/c" })
    resposta.end()
    return
  }
  if (caminho.startsWith("/app")) {
    const relativo = normalize(decodeURIComponent(caminho.slice("/app".length))).replace(/^(\.\.[/\\])+/, "")
    let ficheiro = join(DIST, relativo)
    // Caddy's `try_files`: anything that is not a file routes to the app.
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
// The gateway's WebSocket: pass the request as-is, then it becomes a pipe.
frente.on("upgrade", (pedido, socket, cabeca) => {
  acessos.push(`${pedido.method} ${pedido.url} (upgrade)`)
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

// Wait for the homeserver to respond, through the frontend.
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

// --- the full network, from each context -----------------------------------------
/** Everything that left the browser: request URLs and bodies, WebSocket URLs and frames. */
function escutar(context, saco) {
  context.on("request", (pedido) => {
    saco.push(`PEDIDO ${pedido.method()} ${pedido.url()}`)
    const corpo = pedido.postData()
    if (corpo) saco.push(`CORPO ${corpo}`)
  })
  context.on("page", (page) => {
    page.on("websocket", (ws) => {
      saco.push(`WS ${ws.url()}`)
      ws.on("framesent", (trama) => saco.push(`TRAMA> ${typeof trama.payload === "string" ? trama.payload : trama.payload.toString("latin1")}`))
      ws.on("framereceived", (trama) => saco.push(`TRAMA< ${typeof trama.payload === "string" ? trama.payload : trama.payload.toString("latin1")}`))
    })
    page.on("console", (mensagem) => saco.push(`CONSOLA ${mensagem.text()}`))
  })
}

/*
  Language comes from the context's `locale`, not from `?lingua=pt`, unlike the
  other scripts: an invite link with a query is refused (that's the rule we prove here),
  so whoever opens the link has nowhere to ask for language. Portuguese because the text
  we search for below is in Portuguese.
*/
const CONTEXTO = { locale: "pt-PT" }

/*
  The open community: since 1.4.x the header's heading is the open room, and the
  community's name follows it in `.topbar-comunidade` (exact text, not a prefix).
*/
const comunidadeAberta = (page, nome) => page.locator(".topbar-comunidade").filter({ hasText: new RegExp(`^${nome}$`) }).first()
const dentro = (page) => page.getByRole("button", { name: "Configurações", exact: true }).first().waitFor({ timeout: 90_000 })

try {
  browser = await chromium.launch({ headless: true })

  // ---------------------------------------------------------------------------
  // 1. Account A creates a channel and forges the link, via the UI.
  // ---------------------------------------------------------------------------
  const redeA = []
  const ctxA = await browser.newContext(CONTEXTO)
  escutar(ctxA, redeA)
  const a = await ctxA.newPage()
  await a.goto(APP, { waitUntil: "domcontentloaded" })
  await criarConta(a, { nome: "Ana", frase: FRASE, servidor: NOME })
  await dentro(a)

  await a.getByRole("button", { name: "Criar comunidade" }).first().click()
  await a.locator("form.prompt input").first().fill("adega")
  await a.locator("form.prompt button.primary").first().click()
  await comunidadeAberta(a, "adega").waitFor({ timeout: 30_000 })

  async function cunhar(page) {
    // The single invite sheet, in "by link" mode.
    await page.getByRole("button", { name: "Convidar…" }).first().click()
    await page.locator(".sheet").first().getByRole("button", { name: "Por link" }).click()
    const folha = page.locator(".sheet").first()
    await folha.waitFor({ timeout: 10_000 })
    await folha.getByRole("button", { name: "Criar link" }).click()
    const campo = folha.getByLabel("O teu link")
    await campo.waitFor({ timeout: 15_000 })
    const link = await campo.inputValue()
    const nota = await folha.innerText()
    await folha.getByRole("button", { name: "Fechar" }).click()
    return { link, nota }
  }

  /*
    Since 1.0 "Arca" the sheet gives the SHORT link, `/c#<short code>.<code>`, when the
    server hands out a short code (always, on a current server): no channel id in it at
    all. `codigoDe` reads the code with the core's own parser.
  */
  const codigoDe = (endereco) => parseShortInviteLink(endereco)?.code ?? ""
  const { link, nota } = await cunhar(a)
  const url = new URL(link)
  const codigo = codigoDe(link)
  check("A cunha um link http(s) para o seu próprio anfitrião", url.origin === `http://${NOME}`, url.origin)
  check("o caminho é o literal /c, sem query", url.pathname === "/c" && url.search === "", url.pathname + url.search)
  check("o fragmento é código curto.código, sem o canal, com um código de 16 caracteres", eCodigoDoConvite(codigo) && /^#[^./!:]+\.[^./!:]+$/.test(url.hash), url.hash.replace(/\.[^.]+$/, ".…"))
  check("a folha diz o cuidado a ter com o link", nota.includes("prazo curto"))
  check("e no browser não diz que o link abre no browser", !nota.includes("aplicação instalada"))

  const hash = createHash("sha256").update(codigo).digest("base64url")
  /*
    The code, in every form it could leave in without looking like itself: as-is
    (base64url), in the classic base64 alphabet (`+` and `/` instead of `-` and `_`),
    and encoded AGAIN in base64, both alphabets, which is what would show up if
    someone fed it to `btoa` on the way to a body or header. Without the trailing `=`,
    to catch the version with and without padding. What must emerge is the `sha256`
    of it, and we search for that separately, by verification.
  */
  const variantes = (segredo) => {
    const outraVez = Buffer.from(segredo, "utf8")
    return [
      segredo,
      segredo.replace(/-/g, "+").replace(/_/g, "/"),
      outraVez.toString("base64").replace(/=+$/, ""),
      outraVez.toString("base64url"),
    ]
  }
  const segredos = [...new Set(variantes(codigo))]
  const levouOSegredo = (saco) => saco.filter((linha) => segredos.some((segredo) => linha.includes(segredo)))

  // ---------------------------------------------------------------------------
  // 2. A CLEAN browser opens the link.
  // ---------------------------------------------------------------------------
  const redeB = []
  const ctxB = await browser.newContext(CONTEXTO)
  escutar(ctxB, redeB)
  const b = await ctxB.newPage()
  // Before any page script runs: what it sees when born.
  await b.addInitScript(() => {
    window.__aoNascer = { href: location.href }
  })
  await b.goto(link, { waitUntil: "domcontentloaded" })
  // 1.4.16 F10a: with an invite on the page, the create screen comes first.
  await b.getByRole("form", { name: "Criar conta" }).waitFor({ timeout: 60_000 })
  check("(1.4.16) com um convite, o primeiro ecrã é o de criar conta", (await b.getByRole("heading", { name: "Bem-vindo ao Orwell" }).count()) === 0)
  check("(1.4.16) e tem \"Já tenho conta\"", (await b.getByRole("button", { name: "Já tenho conta" }).count()) === 1)

  const depois = await b.evaluate(() => ({ pathname: location.pathname, hash: location.hash, search: location.search, historia: history.length, nascer: window.__aoNascer.href }))
  check("(a) logo após o arranque o caminho é /app/", depois.pathname === "/app/", depois.pathname)
  check("(a) e o fragmento está vazio", depois.hash === "" && depois.search === "", `${depois.search}${depois.hash}`)
  // The front (like Caddy) sends `/c` to `/app/c` and the browser keeps the fragment.
  check("(a) a página nasceu mesmo com o link inteiro (a limpeza é obra dela)", depois.nascer === link.replace("/c#", "/app/c#"))
  // A new context is born at about:blank (1) and navigates to the link (2). A
  // third entry was the `pushState` which this CANNOT be.
  check("(a) a entrada do histórico foi substituída, e não empilhada", depois.historia <= 2, `length=${depois.historia}`)

  check("o portão diz que há um convite à espera", await b.getByText("Tens um convite à espera. Entra ou cria conta para o abrir.").isVisible())
  // The dialog by its heading: since 1.4.16 the create screen says "Abriste um convite para uma comunidade.", which a text search also finds.
  check("e não pergunta nada enquanto não há conta", !(await b.getByRole("heading", { name: "Convite para uma comunidade" }).isVisible().catch(() => false)))

  const guardado = await b.evaluate(() => sessionStorage.getItem("enclave.convite-pendente"))
  check("o convite ficou no sessionStorage do separador", typeof guardado === "string" && codigoDe(JSON.parse(guardado).curta ?? "") === codigo)
  check("e não no localStorage", await b.evaluate((segredo) => !JSON.stringify({ ...localStorage }).includes(segredo), codigo))

  // 1.4.16 F10a: the yes is the ticked box on the create screen, said in a sentence.
  check("(1.4.16) o ecrã de criar diz que há um convite", await b.getByText("Abriste um convite para uma comunidade.").isVisible())
  check("(1.4.16) e a caixa \"Entrar na comunidade deste convite\" vem marcada", await b.locator('input[name="entrar-no-convite"]').isChecked())
  const tramasAntes = redeB.filter((linha) => linha.startsWith("TRAMA>") && linha.includes("invite.redeem")).length
  check("NUNCA entra sozinho: antes do sim, nenhum invite.redeem saiu", tramasAntes === 0, `${tramasAntes}`)

  // Create account: the server comes from the production host; on localhost the screen
  // assumes 8448, so we pass it this run's address.
  await criarConta(b, { nome: "Bruno", frase: FRASE, servidor: NOME })
  await dentro(b)

  await comunidadeAberta(b, "adega").waitFor({ timeout: 60_000 }).then(
    () => check("(1.4.16) a conta nova entra sem segunda pergunta: o canal aparece e abre", true),
    (erro) => check("(1.4.16) a conta nova entra sem segunda pergunta: o canal aparece e abre", false, erro.message.split("\n")[0]),
  )
  check("(1.4.16) e o diálogo do convite nunca apareceu", !(await b.getByRole("heading", { name: "Convite para uma comunidade" }).isVisible().catch(() => false)))
  check("e o convite saiu do sessionStorage", (await b.evaluate(() => sessionStorage.getItem("enclave.convite-pendente"))) === null)

  const redimidos = redeB.filter((linha) => linha.startsWith("TRAMA>") && linha.includes("invite.redeem"))
  check("(b) saiu exactamente um invite.redeem", redimidos.length === 1, `${redimidos.length}`)
  check("(b) e o que ele leva é o sha256 do código", redimidos.length === 1 && redimidos[0].includes(hash))
  // The channel the invite was for, from A's own `invite.create` (the link no longer names it): searched for in the access log at the end.
  const canal = (() => {
    for (const linha of redeA) {
      if (!linha.startsWith("TRAMA> ") || !linha.includes('"invite.create"')) continue
      try {
        const trama = JSON.parse(linha.slice("TRAMA> ".length))
        if (typeof trama.channel === "string") return trama.channel
      } catch {}
    }
    return ""
  })()
  check("(b) A disse ao servidor para que canal era o convite (para a procura no registo, no fim)", canal.startsWith("!"), canal.slice(0, 12))

  // ---------------------------------------------------------------------------
  // 3. Refusing does not redeem, and cleans up.
  // ---------------------------------------------------------------------------
  const segundo = await cunhar(a)
  for (const variante of variantes(codigoDe(segundo.link))) if (!segredos.includes(variante)) segredos.push(variante)
  const redeC = []
  const ctxC = await browser.newContext(CONTEXTO)
  escutar(ctxC, redeC)
  const c = await ctxC.newPage()
  await c.goto(segundo.link, { waitUntil: "domcontentloaded" })
  // 1.4.16 F10a: refusing is unticking the box on the create screen.
  await criarConta(c, { nome: "Carla", frase: FRASE, servidor: NOME, entrarNoConvite: false })
  await dentro(c)
  await c.waitForTimeout(3_000)
  check("(d) sem a caixa, o diálogo do convite não aparece", !(await c.getByRole("heading", { name: "Convite para uma comunidade" }).isVisible().catch(() => false)))
  check("(d) recusar não manda invite.redeem", redeC.filter((linha) => linha.startsWith("TRAMA>") && linha.includes("invite.redeem")).length === 0)
  check("(d) e limpa o sessionStorage", (await c.evaluate(() => sessionStorage.getItem("enclave.convite-pendente"))) === null)
  check("(d) o canal não aparece a quem recusou", !(await comunidadeAberta(c, "adega").isVisible().catch(() => false)))
  await c.reload({ waitUntil: "domcontentloaded" })
  await dentro(c)
  await c.waitForTimeout(2_000)
  check("(d) e recarregar não volta a perguntar", !(await c.getByRole("heading", { name: "Convite para uma comunidade" }).isVisible().catch(() => false)))

  // ---------------------------------------------------------------------------
  // 4. The same refused invite, received in a conversation and clicked, still
  //    joins after the yes: the use of it is unspent. Since 1.4.11 there is no
  //    field to paste a link (a community is joined by opening its link), so the
  //    old `enclave://` form, which only that field read, is not tried here.
  // ---------------------------------------------------------------------------
  check("não há campo para colar um link (1.4.11)", (await c.locator("button.join-link").count()) === 0)
  await c.evaluate((endereco) => {
    const ancora = document.createElement("a")
    ancora.href = endereco
    ancora.target = "_blank"
    ancora.textContent = "o convite"
    document.body.appendChild(ancora)
    ancora.click()
    ancora.remove()
  }, segundo.link)
  await c.getByRole("heading", { name: "Convite para uma comunidade" }).waitFor({ timeout: 30_000 }).catch(() => {})
  await c.getByRole("button", { name: "Entrar", exact: true }).click().catch(() => {})
  await comunidadeAberta(c, "adega").waitFor({ timeout: 60_000 }).then(
    () => check("(c) o convite recusado, clicado numa conversa, continua a entrar", true),
    (erro) => check("(c) o convite recusado, clicado numa conversa, continua a entrar", false, erro.message.split("\n")[0]),
  )

  // ---------------------------------------------------------------------------
  // 5. From another server it does not redeem.
  // ---------------------------------------------------------------------------
  const antesDoAlheio = redeC.filter((linha) => linha.startsWith("TRAMA>") && linha.includes("invite.redeem")).length
  /*
    A link of ANOTHER server, clicked in the app like the one in step 4. The app reads a
    link as its own only on this account's server (`lerLigacaoInterna`, by the link's
    host since 1.0 "Arca"); a link of another server is left to the browser, like any
    outside link: a new page at that host, no invite prompt here, nothing redeemed. The
    sentence for an invite of another server read at startup ("Só podes usar convites do
    teu servidor") is held by `App.convite.test.tsx`.
  */
  const alheio = formatShortInviteLink("localhost:9999", "zzzzzzzz", "z".repeat(16))
  // The other server, answered here: only to see where the browser went (nothing runs there).
  await ctxC.route("http://localhost:9999/**", (rota) => rota.fulfill({ contentType: "text/html", body: "<!doctype html><title>outro servidor</title>" }))
  const novaPagina = ctxC.waitForEvent("page", { timeout: 10_000 }).catch(() => null)
  await c.evaluate((endereco) => {
    const ancora = document.createElement("a")
    ancora.href = endereco
    ancora.target = "_blank"
    ancora.textContent = "outro convite"
    document.body.appendChild(ancora)
    ancora.click()
    ancora.remove()
  }, alheio)
  const fora = await novaPagina
  await fora?.waitForLoadState("domcontentloaded").catch(() => {})
  const destinoDeFora = fora ? fora.url() : ""
  check("um convite de outro servidor não é lido pela app: vai para o browser, para esse servidor", destinoDeFora.startsWith("http://localhost:9999/"), destinoDeFora.replace(/#.*/, "#…"))
  await fora?.close().catch(() => {})
  await c.waitForTimeout(2_000)
  check("e não abre a pergunta do convite", !(await c.getByRole("heading", { name: "Convite para uma comunidade" }).isVisible().catch(() => false)))
  check("e não sai nenhum invite.redeem por causa dele", redeC.filter((linha) => linha.startsWith("TRAMA>") && linha.includes("invite.redeem")).length === antesDoAlheio)

  // ---------------------------------------------------------------------------
  // 5a. The forged name. A TRUE invite for the vault, with another channel's name
  //     written in the link. Since 1.0 "Arca" (5c) the prompt does not read the name
  //     from the link: it opens the server's seal with the code, and shows the name and
  //     the inviter sealed there. So the forged name never reaches the screen, and
  //     whoever accepts lands where the prompt said.
  // ---------------------------------------------------------------------------
  const terceiro = await cunhar(a)
  const codigoTres = codigoDe(terceiro.link)
  for (const variante of variantes(codigoTres)) if (!segredos.includes(variante)) segredos.push(variante)
  const forjado = `http://${NOME}/app/convite#${encodeURIComponent(`!geral:${NOME}`)}/${codigoTres}`
  const ctxE = await browser.newContext(CONTEXTO)
  const e = await ctxE.newPage()
  /*
    1.4.16 F10a: a NEW account made from an invite joins with no question. The
    question, with the seal's name, is for an account that already existed: Eva
    makes hers first, then opens the forged link, and the gate asks her password.
  */
  await e.goto(APP, { waitUntil: "domcontentloaded" })
  await criarConta(e, { nome: "Eva", frase: FRASE, servidor: NOME })
  await dentro(e)
  await e.goto(forjado, { waitUntil: "domcontentloaded" })
  const senhaDaEva = e.locator('input[name="password"]')
  await senhaDaEva.or(e.getByRole("button", { name: "Configurações", exact: true }).first()).first().waitFor({ timeout: 60_000 })
  if (await senhaDaEva.count()) {
    await senhaDaEva.fill(FRASE)
    await e.getByRole("button", { name: "Entrar", exact: true }).click()
  }
  await dentro(e)
  await e.getByRole("heading", { name: "Convite para uma comunidade" }).waitFor({ timeout: 60_000 })
  const perguntaForjada = await e.locator(".convite-chegado").innerText()
  check(
    "nome forjado: a pergunta mostra o nome do selo (adega), não o do link, e diz que os nomes podem ser falsos",
    perguntaForjada.includes('"adega"') && !perguntaForjada.includes("geral") && perguntaForjada.includes("Os nomes podem ser falsos"),
    perguntaForjada.replace(/\s+/g, " ").slice(0, 160),
  )
  await e.getByRole("button", { name: "Entrar", exact: true }).click()
  await comunidadeAberta(e, "adega").waitFor({ timeout: 60_000 }).then(
    () => check("nome forjado: quem aceita entra na comunidade que a pergunta disse", true),
    (erro) => check("nome forjado: quem aceita entra na comunidade que a pergunta disse", false, erro.message.split("\n")[0]),
  )
  check("nome forjado: e não há aviso de outra comunidade, porque o nome mostrado era o verdadeiro", !(await e.getByText("o nome que ele dizia não era o verdadeiro", { exact: false }).first().isVisible().catch(() => false)))
  check("nome forjado: e a comunidade verdadeira está à vista na barra", await e.locator(".channel-name", { hasText: "adega" }).first().isVisible().catch(() => false))
  await ctxE.close()

  // ---------------------------------------------------------------------------
  // 5b. The gate on a phone, with the invite line on top. Just checks the line
  //     fits and doesn't cover the card; with ORWELL_CAPTURAS=<folder> it saves it.
  // ---------------------------------------------------------------------------
  const ctxD = await browser.newContext({ ...CONTEXTO, viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true })
  const d = await ctxD.newPage()
  await d.goto(link, { waitUntil: "domcontentloaded" })
  // 1.4.16 F10a: the create screen first, with the invite.
  await d.getByRole("form", { name: "Criar conta" }).waitFor({ timeout: 60_000 })
  await d.locator(".gate-convite").waitFor({ timeout: 30_000 })
  /*
    Since the gate's welcome screen (21/11/2026) the card fills the phone screen, so the
    line sits over the card's top edge by design. What it must not cover is the card's
    content: its first child (the logo row) has to start below the line.
  */
  const medidas = await d.evaluate(() => {
    const linha = document.querySelector(".gate-convite").getBoundingClientRect()
    const conteudo = document.querySelector(".gate-card > *").getBoundingClientRect()
    return { linha: { topo: linha.top, fundo: linha.bottom, esquerda: linha.left, direita: linha.right }, conteudoTopo: conteudo.top, largura: innerWidth, rolagem: document.documentElement.scrollWidth }
  })
  check("a 390 px a linha do convite cabe no ecrã", medidas.linha.esquerda >= 0 && medidas.linha.direita <= medidas.largura && medidas.rolagem <= medidas.largura, JSON.stringify(medidas.linha))
  check("e não tapa o conteúdo do cartão do portão", medidas.linha.fundo <= medidas.conteudoTopo, `linha acaba em ${Math.round(medidas.linha.fundo)}, conteúdo começa em ${Math.round(medidas.conteudoTopo)}`)
  if (process.env.ORWELL_CAPTURAS) await d.screenshot({ path: join(process.env.ORWELL_CAPTURAS, "convite-portao-390.png") })
  await ctxD.close()

  // ---------------------------------------------------------------------------
  // 6. The secret, searched for in everything that left any of the three browsers and
  //    in everything the front end logged.
  // ---------------------------------------------------------------------------
  await b.waitForTimeout(1_000)
  for (const [nome, saco] of [["A (quem cunhou)", redeA], ["B (quem abriu o link)", redeB], ["C (quem recusou e depois colou)", redeC]]) {
    const fugas = levouOSegredo(saco)
    check(`(b) nenhum pedido, corpo, trama ou consola de ${nome} levou o código`, fugas.length === 0, fugas.length ? `${fugas.length} linhas, a 1.ª começa por "${fugas[0].slice(0, 40)}"` : `${saco.length} linhas vistas`)
  }
  const pedidosDeB = redeB.filter((linha) => linha.startsWith("PEDIDO"))
  check("(b) e B fez mesmo pedidos (a guarda olhou para alguma coisa)", pedidosDeB.length > 3 && redeB.some((linha) => linha.startsWith("TRAMA>")), `${pedidosDeB.length} pedidos`)

  const doConvite = acessos.filter((linha) => /^GET \/(app\/)?c(\/|$|\?|#)/.test(linha))
  check("o registo de acessos da frente viu o convite ser aberto", doConvite.length >= 2, `${doConvite.length}`)
  check("e só viu o caminho literal: nem canal, nem código, nem query", doConvite.every((linha) => linha === "GET /c" || linha === "GET /app/c"), [...new Set(doConvite)].join(" | "))
  check("em registo de acessos nenhum aparece um código", levouOSegredo(acessos).length === 0)
  check("nem no que o homeserver escreveu para a consola", levouOSegredo([registoDoServidor]).length === 0)
  // The channel id is only searched HERE, in the access log. In the WebSocket frames
  // it travels legitimately (subscribe, send, `invite.create` itself): the server routes
  // by channel and always knows which. What the link promises is that opening it
  // doesn't tell whoever logs HTTP requests who it was for.
  const canalNoRegisto = acessos.filter((linha) => linha.includes(encodeURIComponent(canal)) || linha.includes(canal))
  check("e o id do canal também não passou por nenhum URL", canalNoRegisto.length === 0, canalNoRegisto[0]?.slice(0, 60) ?? "")
} catch (erro) {
  check("o guião chegou ao fim", false, String(erro?.message ?? erro).split("\n")[0])
}

console.log("")
const passaram = results.filter(Boolean).length
console.log(`${passaram}/${results.length} verificações passaram`)
await arrumar(passaram === results.length ? 0 : 1)
