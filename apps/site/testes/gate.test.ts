import { execFileSync, spawnSync } from "node:child_process"
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { dirname, join } from "node:path"
import { fileURLToPath } from "node:url"
import { afterEach, describe, expect, it } from "vitest"
import {
  SUITES,
  arvoreLimpa,
  aprovado,
  executarPlano,
  planoDoGate,
  // @ts-expect-error plain JavaScript script, no declarations: it is run by
  // `node scripts/gate.mjs` and it does not go into any compilation.
} from "../../../scripts/gate-lib.mjs"

/**
 * `npm run gate`: the release gate, one command, one result file per commit.
 *
 * The plan and the verdict are pure functions (`scripts/gate-lib.mjs`). The
 * runner is checked with fake steps. `verificar-gate.mjs` runs for real against
 * a small git repository made here, outside the repository.
 */
interface Passo {
  nome: string
  estado?: string
}

const REPO = join(dirname(fileURLToPath(import.meta.url)), "../../..")

const NOMES = [
  "tecto",
  "limites",
  "limpar",
  "typecheck",
  "suite-protocol",
  "suite-crypto",
  "suite-client-core",
  "suite-server",
  "suite-ui",
  "suite-web",
  "suite-client",
  "suite-site",
  "suite-bot",
  "suite-official-bots",
  "build",
  "pwa",
  "chunk-do-explorar",
  "orcamento",
]

describe("the gate plan", () => {
  it("the plan lists the steps in order", () => {
    const plano = planoDoGate({ existe: () => true }) as Passo[]
    expect(plano.map((p) => p.nome)).toEqual(NOMES)
    expect(SUITES).toHaveLength(10)
  })

  it("skips the Explore chunk check while its script does not exist, and the budget until 1.4.17", () => {
    const plano = planoDoGate({ existe: () => false }) as (Passo & { salto?: string })[]
    expect(plano.find((p) => p.nome === "chunk-do-explorar")?.salto).toBeTruthy()
    expect(plano.find((p) => p.nome === "orcamento")?.salto).toBeTruthy()
    expect(plano.find((p) => p.nome === "typecheck")?.salto).toBeUndefined()
  })

  it("--only keeps the steps with that prefix, --desde starts at that step", () => {
    const so = planoDoGate({ existe: () => true, only: "suite" }) as Passo[]
    expect(so.map((p) => p.nome)).toEqual(NOMES.filter((n) => n.startsWith("suite")))
    const desde = planoDoGate({ existe: () => true, desde: "build" }) as Passo[]
    expect(desde.map((p) => p.nome)).toEqual(["build", "pwa", "chunk-do-explorar", "orcamento"])
    expect(() => planoDoGate({ existe: () => true, desde: "nope" })).toThrow(/no step/)
    expect(() => planoDoGate({ existe: () => true, only: "nope" })).toThrow(/no step/)
  })
})

describe("the gate verdict", () => {
  const todos = (estado: string): Passo[] => NOMES.map((nome) => ({ nome, estado }))

  it("a full green run on a clean tree is approved; skipped steps do not fail it", () => {
    const passos = todos("passed").map((p) => (p.nome === "orcamento" ? { ...p, estado: "skipped" } : p))
    expect(aprovado({ passos, arvoreLimpa: true, parcial: false })).toBe(true)
  })

  it("one failed step makes the result not approved", () => {
    const passos = todos("passed").map((p) => (p.nome === "suite-bot" ? { ...p, estado: "failed" } : p))
    expect(aprovado({ passos, arvoreLimpa: true, parcial: false })).toBe(false)
  })

  it("a dirty tree is not approved", () => {
    expect(aprovado({ passos: todos("passed"), arvoreLimpa: false, parcial: false })).toBe(false)
    expect(arvoreLimpa("")).toBe(true)
    expect(arvoreLimpa(" M packages/ui/src/App.tsx\n")).toBe(false)
    expect(arvoreLimpa("?? scripts/new.mjs\n")).toBe(false)
    // The gate's own result files do not make the tree dirty: a rerun on the same commit finds them.
    expect(arvoreLimpa("?? docs/plans/gate/\n")).toBe(true)
    expect(arvoreLimpa("?? docs/plans/gate/abc.json\n M docs/plans/gate/def.json\n")).toBe(true)
  })

  it("a partial run is never approved", () => {
    expect(aprovado({ passos: todos("passed"), arvoreLimpa: true, parcial: true })).toBe(false)
  })
})

describe("the gate runner", () => {
  const correrCom = (falham: string[]) => {
    const corridos: string[] = []
    return {
      corridos,
      correr: async (passo: Passo) => {
        corridos.push(passo.nome)
        return { codigo: falham.includes(passo.nome) ? 1 : 0, ms: 1, log: `${passo.nome}.log` }
      },
    }
  }

  it("a failed suite does not stop the other suites", async () => {
    const { corridos, correr } = correrCom(["suite-crypto"])
    const passos = (await executarPlano(planoDoGate({ existe: () => true }), correr)) as Passo[]
    expect(corridos).toEqual(NOMES.filter((n) => n !== "orcamento"))
    expect(passos.find((p) => p.nome === "suite-crypto")?.estado).toBe("failed")
    expect(passos.find((p) => p.nome === "suite-official-bots")?.estado).toBe("passed")
    expect(passos.find((p) => p.nome === "orcamento")?.estado).toBe("skipped")
  })

  it("a red typecheck stops before the suites", async () => {
    const { corridos, correr } = correrCom(["typecheck"])
    const passos = (await executarPlano(planoDoGate({ existe: () => true }), correr)) as Passo[]
    expect(corridos).toEqual(["tecto", "limites", "limpar", "typecheck"])
    expect(passos.map((p) => p.nome)).toEqual(NOMES)
    expect(passos.filter((p) => p.estado === "skipped").map((p) => p.nome)).toEqual(NOMES.slice(4))
  })
})

/** A git repository in a temp folder, with the two verify scripts copied in. */
let repo = ""
afterEach(() => {
  if (repo) rmSync(repo, { recursive: true, force: true })
  repo = ""
})

function repositorio(): { git: (...a: string[]) => string; commit: (ficheiro: string, texto: string) => string } {
  repo = mkdtempSync(join(tmpdir(), "orwell-gate-"))
  const git = (...a: string[]): string =>
    execFileSync("git", ["-c", "user.name=Test", "-c", "user.email=test@example.invalid", "-c", "commit.gpgsign=false", ...a], {
      cwd: repo,
      encoding: "utf8",
    }).trim()
  git("init", "-q", "-b", "main")
  mkdirSync(join(repo, "scripts"))
  for (const nome of ["verificar-gate.mjs", "gate-lib.mjs"]) copyFileSync(join(REPO, "scripts", nome), join(repo, "scripts", nome))
  const commit = (ficheiro: string, texto: string): string => {
    mkdirSync(dirname(join(repo, ficheiro)), { recursive: true })
    writeFileSync(join(repo, ficheiro), texto)
    git("add", "-A")
    git("commit", "-q", "-m", `change ${ficheiro}`)
    return git("rev-parse", "HEAD")
  }
  commit("src/app.js", "one\n")
  return { git, commit }
}

function verificar(sha?: string): { codigo: number | null; saida: string } {
  const r = spawnSync(process.execPath, [join(repo, "scripts/verificar-gate.mjs"), ...(sha ? [sha] : [])], {
    cwd: repo,
    encoding: "utf8",
  })
  return { codigo: r.status, saida: r.stdout + r.stderr }
}

const resultado = (commit: string, aprovadoOuNao: boolean): string =>
  `${JSON.stringify({ commit, versao: "1.4.16", inicio: "", fim: "", aprovado: aprovadoOuNao, arvoreLimpa: true, passos: [] }, null, 2)}\n`

describe("verificar-gate.mjs", () => {
  it("refuses a commit with no gate file", () => {
    repositorio()
    expect(verificar().codigo).not.toBe(0)
  })

  it("refuses a gate file that is not approved", () => {
    const { git, commit } = repositorio()
    const sha = git("rev-parse", "HEAD")
    commit(`docs/plans/gate/${sha}.json`, resultado(sha, false))
    expect(verificar().codigo).not.toBe(0)
  })

  it("accepts the commit itself, from a file not yet committed", () => {
    const { git } = repositorio()
    const sha = git("rev-parse", "HEAD")
    mkdirSync(join(repo, "docs/plans/gate"), { recursive: true })
    writeFileSync(join(repo, `docs/plans/gate/${sha}.json`), resultado(sha, true))
    expect(verificar(sha).codigo).toBe(0)
  })

  it("verify accepts a descendant that only adds the gate file", () => {
    const { git, commit } = repositorio()
    const sha = git("rev-parse", "HEAD")
    const depois = commit(`docs/plans/gate/${sha}.json`, resultado(sha, true))
    const r = verificar(depois)
    expect(r.saida).toContain(sha)
    expect(r.codigo).toBe(0)
    expect(verificar().codigo).toBe(0)
  })

  it("verify refuses a descendant that changes code", () => {
    const { git, commit } = repositorio()
    const sha = git("rev-parse", "HEAD")
    commit(`docs/plans/gate/${sha}.json`, resultado(sha, true))
    commit("src/app.js", "two\n")
    expect(verificar().codigo).not.toBe(0)
  })

  it("refuses a file whose commit field does not match its name", () => {
    const { git, commit } = repositorio()
    const sha = git("rev-parse", "HEAD")
    const outro = commit("src/other.js", "x\n")
    // A green file for `sha`, renamed as if it were for `outro`.
    commit(`docs/plans/gate/${outro}.json`, resultado(sha, true))
    expect(verificar(outro).codigo).not.toBe(0)
  })
})

describe("publishing the installers", () => {
  it("checks the gate before anything is sent", () => {
    const guiao = readFileSync(join(REPO, "scripts/publicar-instaladores.mjs"), "utf8")
    const soPreparar = guiao.indexOf("if (!ENVIAR)")
    const gate = guiao.indexOf("verificar-gate.mjs", soPreparar)
    expect(soPreparar).toBeGreaterThan(0)
    const primeiroEnvio = Math.min(
      ...["publicarManifestoNaRelease(", 'correr("ssh"', 'correr("scp"', 'correr("rsync"'].map((m) => {
        const i = guiao.indexOf(m, soPreparar)
        return i < 0 ? Number.POSITIVE_INFINITY : i
      }),
    )
    expect(gate).toBeGreaterThan(soPreparar)
    expect(gate).toBeLessThan(primeiroEnvio)
  })
})
