/**
 * Explore in the built desktop app (1.4.16, P20.1), with the real main process.
 *
 *   npm run build && node scripts/e2e-explore-desktop.mjs
 *
 * Explore is now a chunk of its own, fetched on demand. On the desktop the
 * renderer loads from `file://`, so a chunk address that is not relative breaks
 * there and nowhere else. What is verified:
 *  1. Ana (this core, in Node) founds a community and lists it in Explore;
 *  2. in the built app, a new account opens Explore from the rail: the screen
 *     loads (its chunk comes from `file://`) and shows Ana's card;
 *  3. no error on the page.
 *
 * All local and disposable (`secretaria.mjs`, `servidor-descartavel.mjs`, with
 * `ENCLAVE_EXPLORAR=on`), ports 8582 and 8583.
 */
import * as core from "@enclave/client-core"
import { moradaDeSala } from "@enclave/protocol"
import { criarConta, passarOFicheiroDaConta } from "./conta.mjs"
import { dentro, espera, portaoPronto, verificador } from "./fase7-comum.mjs"
import { abrirSecretaria } from "./secretaria.mjs"
import { levantarServidor } from "./servidor-descartavel.mjs"

/** Script data (given to `createSpace` and `publish`), not interface text. */
const NOME = "Cestaria"
const DESCRICAO = "Vime, cana e junco."
/** `errors.codigo(910)` in pt.ts: built, as the interface builds it, from the word and the number. */
const ERRO_910 = ["Erro", 910].join(" ")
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

async function ate(pergunta, ms = 30_000) {
  const fim = Date.now() + ms
  while (Date.now() < fim) {
    if (await Promise.resolve().then(pergunta).catch(() => false)) return true
    await espera(250)
  }
  return false
}

const srv = await levantarServidor({ frente: 8582, servidor: 8583, sfu: 0, etiqueta: "explore-desktop", env: { ENCLAVE_EXPLORAR: "on" } })
let sec
let ana
async function arrumar(codigo) {
  ana?.disconnect()
  await sec?.fechar().catch(() => {})
  srv.fechar()
  process.exit(codigo)
}

try {
  // 1. Ana lists a community.
  const vault = new core.Vault(new MemoryVaultBackend())
  await vault.create("frase-passe-de-teste")
  ana = new core.Session(vault, { armazem: new core.ArmazemEmMemoria() })
  const identidade = await ana.createIdentity(srv.NOME)
  await ana.escolherSalaComum?.(false)
  await ana.connect()
  const canal = moradaDeSala(srv.NOME)
  await ana.createSpace(canal, [], NOME)
  check("a Ana fundou a comunidade", await ate(() => ana.founderOf(canal) === identidade.address))
  check("o servidor tem o Explorar", await ate(() => ana.explore().available(), 10_000))
  await ana.explore().publish(canal, { description: DESCRICAO })
  check("a comunidade está no índice", (await ana.explore().index()).listings.some((l) => l.canal === canal))

  // 2. The built app opens Explore.
  sec = await abrirSecretaria({ rotulo: "explore-desktop" })
  const page = sec.page
  const erros = []
  page.on("pageerror", (e) => erros.push(e.message))
  await portaoPronto(page)
  await criarConta(page, { nome: "Rui", frase: "frase-de-verificacao-2026", servidor: srv.NOME, canalOficial: false, ficheiro: false })
  // The account file is a download in a browser and a save dialog here: "Fazer mais tarde".
  await passarOFicheiroDaConta(page, { guardar: false })
  await dentro(page)
  check("a app trabalha a partir de file://", page.url().startsWith("file://"), page.url())
  await page.getByRole("button", { name: "Explorar comunidades", exact: true }).first().click({ timeout: 30_000 })
  const cartao = page.locator(".explorar-cartao", { has: page.getByRole("heading", { name: NOME, exact: true }) }).first()
  check("o Explorar abre na app construída e mostra o cartão da Ana", await cartao.waitFor({ timeout: 30_000 }).then(() => true, () => false))
  check("sem Erro 910", (await page.getByText(ERRO_910).count()) === 0)

  // 3. No error on the page.
  check("nenhum erro na página", erros.length === 0, erros.slice(0, 3).join(" | "))
  await arrumar(resumo() ? 0 : 1)
} catch (erro) {
  console.error(erro)
  console.error(sec?.registo.slice(-30).join("\n"))
  await arrumar(1)
}
