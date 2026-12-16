#!/usr/bin/env node
/**
 * Explore is its own chunk (1.4.16, P20.1). Run after `npm run build`:
 *
 *   node scripts/verificar-chunk-do-explorar.mjs [dist folder]   (default apps/web/dist)
 *
 * Passes when a JS file in `<dist>/assets` that is not the index holds the
 * string `explorar-cartao` (a class only the Explore screen writes), and no
 * index file holds it. A static import of the screen left anywhere pulls it
 * back into the index, and this fails. Exit 0 on pass, 1 on fail.
 */
import { existsSync, readdirSync, readFileSync } from "node:fs"
import { join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const MARCA = "explorar-cartao"

/** `{ ok, chunk?, motivo? }` for a built `dist` folder. */
export function verificarChunkDoExplorar(dist) {
  const assets = join(dist, "assets")
  if (!existsSync(assets)) return { ok: false, motivo: `no ${assets}: run npm run build first` }
  const js = readdirSync(assets).filter((nome) => nome.endsWith(".js"))
  const comMarca = js.filter((nome) => readFileSync(join(assets, nome), "utf8").includes(MARCA))
  const ehIndex = (nome) => nome.startsWith("index")
  const noIndex = comMarca.filter(ehIndex)
  if (noIndex.length > 0) return { ok: false, motivo: `the index holds the Explore screen (${noIndex.join(", ")}): a static import is left` }
  const chunk = comMarca.find((nome) => !ehIndex(nome))
  if (!chunk) return { ok: false, motivo: `no JS file in ${assets} holds ${MARCA}` }
  return { ok: true, chunk }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const raiz = fileURLToPath(new URL("..", import.meta.url))
  const dist = resolve(process.argv[2] ?? join(raiz, "apps/web/dist"))
  const resultado = verificarChunkDoExplorar(dist)
  if (resultado.ok) console.log(`Explore chunk: ${resultado.chunk} (not in the index)`)
  else console.error(`Explore chunk check failed: ${resultado.motivo}`)
  process.exit(resultado.ok ? 0 : 1)
}
