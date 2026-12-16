/**
 * Pure parts of the release gate (`scripts/gate.mjs`, `npm run gate`):
 * the plan, the runner loop and the verdict. No process is started here and
 * no file is read, so the tests can drive all of it with fake steps.
 */

/**
 * The ten test suites, in the order of `npm test` (root `package.json`) and of
 * the CI step "Test suites". `apps/site/testes/ci-igual-ao-gate.test.ts` fails
 * when the three lists differ.
 */
export const SUITES = [
  "packages/protocol",
  "packages/crypto",
  "packages/client-core",
  "apps/server",
  "packages/ui",
  "apps/web",
  "apps/client",
  "apps/site",
  "apps/bot",
  "apps/official-bots",
]

/** The packages of a shell loop `for pacote in a b c; do`, or [] without one. */
export function pacotesDoLaco(texto) {
  const laco = /for pacote in ([^;\n]+?)\s*(?:;|\n)\s*do\b/.exec(texto)
  return laco ? laco[1].trim().split(/\s+/) : []
}

/** The script that checks the Explore chunk (F4 of 1.4.16). The step is skipped while it does not exist. */
export const GUIAO_DO_CHUNK = "scripts/verificar-chunk-do-explorar.mjs"

/**
 * The steps, in order. Each one is `{ nome, comando }` (a command run from the
 * repository root), `{ nome, accao: "limpar" }` (done in the gate's own
 * process) or carries `salto`, the reason it is skipped. `bloqueia`: when the
 * step fails, every later step is skipped.
 *
 * `existe(relativePath)` says whether a file exists (injected for the tests).
 * `only`: keep the steps whose name starts with it. `desde`: start at that step.
 */
export function planoDoGate({ existe, only, desde } = {}) {
  const passos = [
    { nome: "tecto", comando: ["node", "scripts/tecto-da-sessao.mjs"] },
    { nome: "limites", comando: ["node", "scripts/verificar-limites-dos-testes.mjs"] },
    { nome: "limpar", accao: "limpar", bloqueia: true },
    { nome: "typecheck", comando: ["npm", "run", "typecheck"], bloqueia: true },
    ...SUITES.map((pacote) => ({
      nome: `suite-${pacote.split("/")[1]}`,
      comando: ["npx", "vitest", "run", "--root", pacote],
    })),
    { nome: "build", comando: ["npm", "run", "build"] },
    { nome: "pwa", comando: ["node", "scripts/verificar-pwa.mjs", "--sem-construir"] },
    existe(GUIAO_DO_CHUNK)
      ? { nome: "chunk-do-explorar", comando: ["node", GUIAO_DO_CHUNK] }
      : { nome: "chunk-do-explorar", salto: `${GUIAO_DO_CHUNK} does not exist yet` },
    { nome: "orcamento", salto: "the budget check arrives in 1.4.17" },
  ]
  let escolhidos = passos
  if (desde !== undefined) {
    const i = passos.findIndex((p) => p.nome === desde)
    if (i < 0) throw new Error(`--desde=${desde}: no step with that name. Steps: ${passos.map((p) => p.nome).join(", ")}`)
    escolhidos = passos.slice(i)
  }
  if (only !== undefined) {
    escolhidos = escolhidos.filter((p) => p.nome.startsWith(only))
    if (escolhidos.length === 0) throw new Error(`--only=${only}: no step starts with that. Steps: ${passos.map((p) => p.nome).join(", ")}`)
  }
  return escolhidos
}

/**
 * Runs the plan, one step after the other. `correr(passo)` runs one step and
 * resolves to `{ codigo, ms, log }`. A failed suite does not stop the others;
 * a failed blocking step (`limpar`, `typecheck`) skips everything after it.
 * Returns one record per step: `{ nome, estado, ms, log }`, plus `porque` for a skip.
 */
export async function executarPlano(plano, correr, aoAcabar = () => {}) {
  const passos = []
  let parado = null
  for (const passo of plano) {
    const registo = { nome: passo.nome, estado: "skipped", ms: 0, log: null }
    passos.push(registo)
    if (parado) {
      registo.porque = `${parado} failed`
    } else if (passo.salto) {
      registo.porque = passo.salto
    } else {
      const { codigo, ms, log } = await correr(passo)
      registo.estado = codigo === 0 ? "passed" : "failed"
      registo.ms = ms
      registo.log = log
      if (registo.estado === "failed" && passo.bloqueia) parado = passo.nome
    }
    aoAcabar(registo, passos)
  }
  return passos
}

/** `git status --porcelain` output says a clean tree. The gate's own result files do not count. */
export function arvoreLimpa(porcelana) {
  return porcelana
    .split("\n")
    .filter((linha) => linha.trim() !== "")
    .every((linha) => linha.slice(3).replace(/^"|"$/g, "").startsWith("docs/plans/gate/"))
}

/** Approved: a full run (no --only, no --desde), on a clean tree, with no failed step. */
export function aprovado({ passos, arvoreLimpa: limpa, parcial }) {
  return !parcial && limpa && passos.length > 0 && passos.every((p) => p.estado !== "failed")
}
