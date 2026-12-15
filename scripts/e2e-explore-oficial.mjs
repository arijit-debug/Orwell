/**
 * The official community in Explore (1.4.13), in real browsers.
 *
 *   npm run build
 *   node scripts/e2e-explore-oficial.mjs                  (chromium and webkit)
 *
 * A server with Explore and the public community on. A fresh account that did NOT join the
 * official community at sign-up (1440x900):
 *  1. the empty conversation says the official community is in Explore;
 *  2. Explore ("Explorar comunidades" on the rail) shows it first, marked official, with a count;
 *  3. "Entrar" joins it and opens it; back in Explore the card says "Abrir".
 * 1.4.14: a Node core (the founder) first publishes the community's icon; the card's image
 * must be that icon, before joining (from the index), after joining (the account's own copy)
 * and at 390 px, and never the letter "O".
 * Then at 390 px the same account sees it in the Explore tab. Local by construction
 * (`servidor-descartavel.mjs`), ports 8851 and 8852. Screenshots in `capturas/explore-oficial-*`.
 */
import { join } from "node:path"
import * as core from "@enclave/client-core"
import { chromium, webkit } from "playwright"
import { criarConta } from "./conta.mjs"
import { verificador } from "./fase7-comum.mjs"
import { RAIZ, levantarServidor } from "./servidor-descartavel.mjs"

const MOTORES = (process.env.E2E_MOTORES ?? "chromium,webkit").split(",").map((m) => m.trim()).filter(Boolean)
const TIPOS = { chromium, webkit }
const { check, resumo } = verificador()

// A 16x16 PNG (a gradient): the official community's icon, published by its founder (1.4.14).
const ICONE = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAABlElEQVR4nAXBkQLFIAAAwH3J+PE4juM4juM4juM4Hh/vi97d5Q5+wROEIAYpyEEJatCCHoxgBivYwQmXO/pFTxSiGKUoRyWqUYt6NKIZrWhHJ17u5Jc8SUhikpKclKQmLenJSGaykp2cdLmzX/ZkIYtZynJWspq1rGcjm9nKdnby5S5+xVOEIhapyEUpatGKXoxiFqvYxSmXu/pVTxWqWKUqV6WqVat6NapZrWpXp17u5tc8TWhik5rclKY2renNaGazmt2cdrm7X/d0oYtd6nJXutq1rnejm93qdnf65R5+wzOEIQ5pyEMZ6tCGPoxhDmvYwxmXe/pNzxSmOKUpT2WqU5v6NKY5rWlPZ17u5bc8S1jikpa8lKUubenLWOaylr2cdbm33/ZsYYtb2vJWtrq1rW9jm9va9nb25T5+x3OEIx7pyEc56tGOfoxjHuvYxzmX+/V7Pa/wiq/0yq/yqq/26q/xmq/12q/zXm5+PAQiiUyh0ugMJovNcbk/v8/zCZ/4SZ/8KZ/6aZ/+GZ/5WZ/9Od8f/vq4EDqySnYAAAAASUVORK5CYII="

class CofreEmMemoria {
  bytes = null
  supportsOsProtection = false
  async read() { return this.bytes }
  async write(b) { this.bytes = b }
  async clear() { this.bytes = null }
}

/** The card's image: its src and whether the browser decoded it; and whether a letter is drawn instead. */
async function imagemDoCartao(cartao) {
  return cartao.evaluate((el) => {
    const img = el.querySelector(".room-icon img")
    return { src: img?.getAttribute("src") ?? null, decodificada: img instanceof HTMLImageElement && img.complete && img.naturalWidth > 0, letra: el.querySelector(".explorar-inicial") !== null }
  })
}

async function esperarAte(predicado, rotulo, prazoMs = 30_000) {
  const inicio = Date.now()
  while (Date.now() - inicio < prazoMs) {
    if (await predicado()) return
    await new Promise((r) => setTimeout(r, 200))
  }
  throw new Error(`timed out waiting for: ${rotulo}`)
}

const srv = await levantarServidor({ frente: 8851, servidor: 8852, etiqueta: "explore-oficial", contasAntigas: false, env: { ENCLAVE_EXPLORAR: "on", ENCLAVE_SALA_PUBLICA: "on" } })
let fundador
try {
  // The founder: a Node core that joins the public community first (it claims it) and publishes the icon.
  const vault = new core.Vault(new CofreEmMemoria())
  await vault.create("frase-de-teste-do-fundador")
  fundador = new core.Session(vault)
  await fundador.createIdentity(srv.NOME)
  await fundador.escolherSalaComum(true)
  await fundador.connect()
  const SALA = `!orwell:${srv.NOME}`
  await esperarAte(() => fundador.salaPublica.juntos && fundador.mayEditChannel(SALA), "the founder is in the public community and may edit it")
  await fundador.updateSpaceMeta(SALA, { name: "Orwell", icon: ICONE })
  await esperarAte(() => fundador.spaceMeta(SALA)?.iconRef !== undefined, "the icon is stored")
  check("the founder published the official community's icon", true)
  for (const motor of MOTORES) {
    const browser = await TIPOS[motor].launch()
    try {
      const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
      const erros = []
      page.on("pageerror", (e) => erros.push(String(e?.message ?? e)))
      await page.goto(srv.APP)
      await criarConta(page, { nome: `Of${motor.slice(0, 4)}`, servidor: srv.NOME, canalOficial: false })
      const vazio = page.locator(".empty-state")
      check(`${motor}: the empty screen says the official community is in Explore`, await vazio.getByText("A comunidade oficial do Orwell está no Explorar.").waitFor({ timeout: 30_000 }).then(() => true, () => false))
      await page.getByRole("button", { name: "Explorar comunidades", exact: true }).first().click()
      const primeiro = page.locator(".marketplace-grid > li").first()
      await primeiro.waitFor({ timeout: 30_000 })
      check(`${motor}: Explore shows the official community first`, (await primeiro.getAttribute("class"))?.includes("explorar-oficial") === true)
      check(`${motor}: marked official, with a count`, (await primeiro.locator(".selo-oficial").count()) === 1 && /membro/.test(await primeiro.innerText()))
      await primeiro.locator(".room-icon img").waitFor({ timeout: 10_000 }).catch(() => {})
      const antes = await imagemDoCartao(primeiro)
      check(`${motor}: before joining, the card's image is the official icon (from the index)`, antes.src === ICONE && antes.decodificada && !antes.letra, JSON.stringify({ ...antes, src: antes.src?.slice(0, 40) }))
      await page.waitForTimeout(800)
      await page.screenshot({ path: join(RAIZ, "capturas", `explore-oficial-${motor}-1440.png`) })
      await primeiro.getByRole("button", { name: /^Entrar/ }).click()
      const dentro = await page.locator(".sidebar .channel-row .channel-name", { hasText: "Orwell" }).first().waitFor({ timeout: 60_000 }).then(() => true, () => false)
      check(`${motor}: "Entrar" joins it (it is in the communities)`, dentro)
      await page.getByRole("button", { name: "Explorar comunidades", exact: true }).first().click()
      check(`${motor}: back in Explore the card says "Abrir"`, await page.locator(".explorar-oficial").getByRole("button", { name: /^Abrir/ }).waitFor({ timeout: 30_000 }).then(() => true, () => false))
      // A member: the card draws what the rail draws (the account's own copy, resolved from the media store).
      await page.locator(".explorar-oficial .room-icon img").waitFor({ timeout: 20_000 }).catch(() => {})
      const membro = await imagemDoCartao(page.locator(".explorar-oficial").first())
      const doCarril = await page.evaluate(() => [...document.querySelectorAll(".channel-row, .carril-comunidade, [data-canal]")].map((el) => el.querySelector(".room-icon img")?.getAttribute("src")).find(Boolean) ?? null)
      check(`${motor}: as a member, the card's image is the official icon, the same as the rail's`, membro.decodificada && !membro.letra && membro.src !== null && (doCarril === null || membro.src === doCarril), JSON.stringify({ src: membro.src?.slice(0, 40), doCarril: doCarril?.slice(0, 40) }))
      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(600)
      await page.locator("nav.separadores").getByRole("button", { name: "Explorar", exact: true }).click()
      check(`${motor} 390px: the official card is in the Explore tab`, await page.locator(".explorar-oficial").first().waitFor({ timeout: 20_000 }).then(() => true, () => false))
      const telemovel = await imagemDoCartao(page.locator(".explorar-oficial").first())
      check(`${motor} 390px: the card's image is the official icon`, telemovel.decodificada && !telemovel.letra && telemovel.src !== null, JSON.stringify({ src: telemovel.src?.slice(0, 40) }))
      const largura = await page.evaluate(() => document.documentElement.scrollWidth)
      check(`${motor} 390px: no horizontal scroll`, largura <= 390, String(largura))
      await page.screenshot({ path: join(RAIZ, "capturas", `explore-oficial-${motor}-390.png`) })
      check(`${motor}: no page error`, erros.length === 0, erros.slice(0, 2).join(" | "))
    } finally {
      await browser.close()
    }
  }
} finally {
  fundador?.disconnect?.()
  await srv.fechar()
}
process.exit(resumo() ? 0 : 1)
