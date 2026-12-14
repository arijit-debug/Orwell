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
 * Then at 390 px the same account sees it in the Explore tab. Local by construction
 * (`servidor-descartavel.mjs`), ports 8851 and 8852. Screenshots in `capturas/explore-oficial-*`.
 */
import { join } from "node:path"
import { chromium, webkit } from "playwright"
import { criarConta } from "./conta.mjs"
import { verificador } from "./fase7-comum.mjs"
import { RAIZ, levantarServidor } from "./servidor-descartavel.mjs"

const MOTORES = (process.env.E2E_MOTORES ?? "chromium,webkit").split(",").map((m) => m.trim()).filter(Boolean)
const TIPOS = { chromium, webkit }
const { check, resumo } = verificador()

const srv = await levantarServidor({ frente: 8851, servidor: 8852, etiqueta: "explore-oficial", contasAntigas: false, env: { ENCLAVE_EXPLORAR: "on", ENCLAVE_SALA_PUBLICA: "on" } })
try {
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
      await page.waitForTimeout(800)
      await page.screenshot({ path: join(RAIZ, "capturas", `explore-oficial-${motor}-1440.png`) })
      await primeiro.getByRole("button", { name: /^Entrar/ }).click()
      const dentro = await page.locator(".sidebar .channel-row .channel-name", { hasText: "Orwell" }).first().waitFor({ timeout: 60_000 }).then(() => true, () => false)
      check(`${motor}: "Entrar" joins it (it is in the communities)`, dentro)
      await page.getByRole("button", { name: "Explorar comunidades", exact: true }).first().click()
      check(`${motor}: back in Explore the card says "Abrir"`, await page.locator(".explorar-oficial").getByRole("button", { name: /^Abrir/ }).waitFor({ timeout: 30_000 }).then(() => true, () => false))
      await page.setViewportSize({ width: 390, height: 844 })
      await page.waitForTimeout(600)
      await page.locator("nav.separadores").getByRole("button", { name: "Explorar", exact: true }).click()
      check(`${motor} 390px: the official card is in the Explore tab`, await page.locator(".explorar-oficial").first().waitFor({ timeout: 20_000 }).then(() => true, () => false))
      const largura = await page.evaluate(() => document.documentElement.scrollWidth)
      check(`${motor} 390px: no horizontal scroll`, largura <= 390, String(largura))
      await page.screenshot({ path: join(RAIZ, "capturas", `explore-oficial-${motor}-390.png`) })
      check(`${motor}: no page error`, erros.length === 0, erros.slice(0, 2).join(" | "))
    } finally {
      await browser.close()
    }
  }
} finally {
  await srv.fechar()
}
process.exit(resumo() ? 0 : 1)
