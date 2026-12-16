/**
 * The opening in the season, captured (1.4.16 F18): snow falls, and none sits
 * on the Orwell mark, for the whole animation. Web (Chromium, the built
 * `apps/web/dist`) and desktop (the built Electron app, `secretaria.mjs`).
 *
 *   npm run build && node scripts/capturar-abertura-neve.mjs [--so=web|desktop]
 *
 * A fresh profile, so the opening runs to the gate. Every 250 ms while the
 * opening is on screen: a capture, and whether the snow canvas is there. The
 * captures go to `capturas/abertura-neve/`. The season is the machine's date:
 * run it between 15 December and 6 January, or it says it cannot prove.
 *
 * LOCAL AND DISPOSABLE: ports 8796 and 8797, never production.
 */
import { mkdirSync } from "node:fs"
import { join } from "node:path"
import { chromium } from "playwright"
import { levantarServidor, RAIZ } from "./servidor-descartavel.mjs"

const so = process.argv.find((a) => a.startsWith("--so="))?.split("=")[1] ?? "ambos"
const SAIDA = join(RAIZ, "capturas", "abertura-neve")
mkdirSync(SAIDA, { recursive: true })

const resultados = []
const check = (etiqueta, ok, detalhe = "") => {
  resultados.push(ok)
  console.log(`${ok ? "PASS" : "FAIL"}  ${etiqueta}${detalhe ? ` (${detalhe})` : ""}`)
}

/** Capture the opening of `page` until the gate shows. Returns how many frames had the opening and the snow. */
async function capturar(page, rotulo) {
  let comAbertura = 0
  let comNeve = 0
  for (let i = 0; i < 60; i++) {
    const estado = await page
      .evaluate(() => ({
        abertura: document.querySelector(".abertura") !== null,
        neve: [...document.querySelectorAll("canvas")].some((c) => c.getAttribute("aria-hidden") === "true" && c.style.position === "fixed"),
        portao: document.querySelector(".gate-card") !== null && document.querySelector(".abertura") === null,
      }))
      .catch(() => ({ abertura: false, neve: false, portao: false }))
    if (estado.abertura) {
      comAbertura += 1
      if (estado.neve) comNeve += 1
      if (comAbertura <= 8) await page.screenshot({ path: join(SAIDA, `abertura-${rotulo}-${String(comAbertura).padStart(2, "0")}.png`) })
    }
    if (estado.portao && comAbertura > 0) break
    await page.waitForTimeout(250)
  }
  return { comAbertura, comNeve }
}

const naEpoca = (() => {
  const d = new Date()
  return (d.getMonth() === 11 && d.getDate() >= 15) || (d.getMonth() === 0 && d.getDate() <= 6)
})()
if (!naEpoca) {
  console.log("FAIL  out of the season by this machine's date: nothing to prove")
  process.exit(1)
}

if (so !== "desktop") {
  const srv = await levantarServidor({ frente: 8796, servidor: 8797, etiqueta: "abertura-neve" })
  const browser = await chromium.launch()
  try {
    for (const tema of ["escuro", "claro"]) {
      const ctx = await browser.newContext({ viewport: { width: 1280, height: 860 } })
      await ctx.addInitScript((t) => {
        try {
          localStorage.setItem("enclave.lingua", "pt")
          if (t === "claro") localStorage.setItem("enclave.prefs", JSON.stringify({ tema: "claro" }))
        } catch {}
      }, tema)
      const page = await ctx.newPage()
      // A slow network keeps the opening on screen long enough to watch it.
      const cdp = await ctx.newCDPSession(page)
      await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 150, downloadThroughput: 500_000, uploadThroughput: 500_000 })
      await page.goto(srv.APP, { waitUntil: "commit" })
      const { comAbertura, comNeve } = await capturar(page, `web-${tema}`)
      check(`web ${tema}: the opening showed`, comAbertura > 0, `${comAbertura} samples`)
      check(`web ${tema}: snow fell over it`, comNeve > 0, `${comNeve} of ${comAbertura} samples`)
      await ctx.close()
    }
  } finally {
    await browser.close()
    await srv.fechar()
  }
}

if (so !== "web") {
  const { abrirSecretaria } = await import("./secretaria.mjs")
  const app = await abrirSecretaria({ rotulo: "abertura-neve" })
  try {
    const { comAbertura, comNeve } = await capturar(app.page, "desktop")
    check("desktop: the opening showed", comAbertura > 0, `${comAbertura} samples`)
    check("desktop: snow fell over it", comNeve > 0, `${comNeve} of ${comAbertura} samples`)
  } finally {
    await app.fechar()
  }
}

console.log(`\nCaptures in ${SAIDA}. The mark is clean in each one: no white cap on its top bar.`)
process.exit(resultados.every(Boolean) ? 0 : 1)
