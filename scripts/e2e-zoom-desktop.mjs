/**
 * The zoom keys of the desktop app (1.4.16, F12), with the real main process.
 *
 *   npm run build && node scripts/e2e-zoom-desktop.mjs
 *
 * What is verified, on the gate (no account and no server needed):
 *  1. Mod and "=" goes up by 0.5, twice; Mod and "-" goes down by 0.5;
 *  2. Mod and "0" puts it back to 0, then up again to 1;
 *  3. the level is in `zoom.json` in the data folder;
 *  4. close and open with the same data folder: the window opens at that level;
 *  5. a key without Mod changes nothing.
 * Mod is Command on macOS, Ctrl elsewhere. The level is read from the main process
 * (`webContents.getZoomLevel`), and the page's `devicePixelRatio` follows it.
 * All local and disposable (`secretaria.mjs`).
 */
import { readFileSync } from "node:fs"
import { join } from "node:path"
import { espera, verificador } from "./fase7-comum.mjs"
import { abrirSecretaria } from "./secretaria.mjs"

const { check, resumo } = verificador()
const MOD = process.platform === "darwin" ? "meta" : "control"

/**
 * A key as the system sends it: `webContents.sendInputEvent` goes through the
 * browser process, where `before-input-event` listens. Playwright's keyboard
 * goes straight to the page over the debugging protocol and skips it.
 */
const tecla = (sec, keyCode, comMod = true) =>
  sec.app.evaluate(
    ({ BrowserWindow }, { keyCode, modificadores }) => {
      const janela = BrowserWindow.getAllWindows().find((w) => w.getTitle() === "Orwell" || w.webContents.getURL().includes("index.html"))
      janela?.webContents.sendInputEvent({ type: "keyDown", keyCode, modifiers: modificadores })
      janela?.webContents.sendInputEvent({ type: "keyUp", keyCode, modifiers: modificadores })
    },
    { keyCode, modificadores: comMod ? [MOD] : [] },
  )

const nivel = (sec) =>
  sec.app.evaluate(({ BrowserWindow }) => {
    const janela = BrowserWindow.getAllWindows().find((w) => w.getTitle() === "Orwell" || w.webContents.getURL().includes("index.html"))
    return janela ? janela.webContents.getZoomLevel() : null
  })

async function ate(pergunta, ms = 10_000) {
  const fim = Date.now() + ms
  while (Date.now() < fim) {
    if (await pergunta()) return true
    await espera(150)
  }
  return false
}

let sec = await abrirSecretaria({ rotulo: "zoom" })
let codigo = 1
try {
  await sec.page.locator(".gate").first().waitFor({ timeout: 60_000 })
  check("opens at level 0", (await nivel(sec)) === 0, String(await nivel(sec)))
  const proporcaoBase = await sec.page.evaluate(() => window.devicePixelRatio)

  await tecla(sec, "=")
  check("Mod and = goes up to 0.5", await ate(async () => (await nivel(sec)) === 0.5), String(await nivel(sec)))
  await tecla(sec, "=")
  check("again: 1", await ate(async () => (await nivel(sec)) === 1), String(await nivel(sec)))
  await tecla(sec, "-")
  check("Mod and - goes down to 0.5", await ate(async () => (await nivel(sec)) === 0.5), String(await nivel(sec)))
  await tecla(sec, "0")
  check("Mod and 0 puts it back to 0", await ate(async () => (await nivel(sec)) === 0), String(await nivel(sec)))
  await tecla(sec, "=", false)
  await espera(500)
  check("= without Mod changes nothing", (await nivel(sec)) === 0, String(await nivel(sec)))
  await tecla(sec, "=")
  await tecla(sec, "=")
  check("up to 1 again", await ate(async () => (await nivel(sec)) === 1), String(await nivel(sec)))
  const guardado = await ate(async () => {
    try {
      return JSON.parse(readFileSync(join(sec.dados, "zoom.json"), "utf8")).nivel === 1
    } catch {
      return false
    }
  })
  check("the level is in zoom.json", guardado)

  const dados = sec.dados
  await sec.fechar({ guardarDados: true })
  sec = await abrirSecretaria({ rotulo: "zoom-de-novo", dados })
  await sec.page.locator(".gate").first().waitFor({ timeout: 60_000 })
  check("after close and open, the level stays at 1", await ate(async () => (await nivel(sec)) === 1), String(await nivel(sec)))
  const proporcao = await sec.page.evaluate(() => window.devicePixelRatio)
  check("the page is drawn bigger", proporcao > proporcaoBase, `${proporcaoBase} -> ${proporcao}`)
  codigo = resumo() ? 0 : 1
} catch (erro) {
  console.error(erro)
  console.error(sec?.registo.slice(-20).join("\n"))
} finally {
  await sec?.fechar().catch(() => {})
}
process.exit(codigo)
