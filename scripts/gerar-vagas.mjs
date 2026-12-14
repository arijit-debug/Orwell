#!/usr/bin/env node
/**
 * The volunteer roles page ("Join us", 1.4.13): from `docs/vagas.md` to data.
 *
 * `docs/vagas.md` is the page text, word for word, in English.
 * It is the single source: this script reads it and writes
 * `packages/ui/src/vagas/vagas.gen.ts`, which `screens/chat/Vagas.tsx` draws in
 * the "Join us" room of the official community. Nobody edits the generated
 * file, and nobody rewrites the text here: the parser only splits it.
 *
 * The shape of the source, and the parser refuses anything else:
 *
 *   ## <hero title>
 *   <paragraphs of the appeal>
 *   <!-- tier: <tier name> -->           (three times, in order of need)
 *   ### <role>                          (one or more per tier)
 *   <description, one line>
 *   This role is paid on results: <terms>   (optional, one line)
 *   You: <who we are looking for>
 *   ### How to apply
 *   <intro line>
 *   - <list item>                       (one or more)
 *   <paragraphs>; the last one is the voluntary note
 *
 * The tier subtitles are not in that text: they are the words
 * for the tier headings (14/12/2026), kept here by tier name.
 *
 * Usage: node scripts/gerar-vagas.mjs
 * `packages/ui/src/vagas/vagas.test.ts` fails when the generated file is out of date.
 */
import { readFileSync, writeFileSync } from "node:fs"
import { dirname, join } from "node:path"
import { fileURLToPath, pathToFileURL } from "node:url"

const RAIZ = join(dirname(fileURLToPath(import.meta.url)), "..")
export const CAMINHO_DO_TEXTO = join(RAIZ, "docs/vagas.md")
export const CAMINHO_DO_MODULO = join(RAIZ, "packages/ui/src/vagas/vagas.gen.ts")

/** The subtitle for each tier, by its name in `docs/vagas.md`. */
export const SUBTITULOS_DOS_NIVEIS = {
  "Needed most": "Where help changes the most, right now.",
  "Needed soon": "The next things that hold Orwell back.",
  "Always welcome": "Valuable at any time.",
}

const TITULO_DA_CANDIDATURA = "How to apply"

/** The line that says a role is paid on results (fundraising, 14/12/2026). The page draws it as a box. */
export const INICIO_DO_PAGO = "This role is paid on results: "

function falhar(motivo) {
  throw new Error(`docs/vagas.md: ${motivo}`)
}

/** Paragraphs: runs of non-empty lines, joined with nothing changed but the line break. */
function paragrafos(linhas) {
  const saida = []
  let actual = []
  for (const linha of linhas) {
    if (linha.trim() === "") {
      if (actual.length > 0) saida.push(actual.join(" "))
      actual = []
    } else actual.push(linha)
  }
  if (actual.length > 0) saida.push(actual.join(" "))
  return saida
}

export function lerVagas(texto) {
  const linhas = texto.replace(/\r\n/g, "\n").split("\n")
  let i = 0
  const saltarVazias = () => {
    while (i < linhas.length && linhas[i].trim() === "") i += 1
  }

  saltarVazias()
  const cabeca = /^## (.+)$/.exec(linhas[i] ?? "")
  if (!cabeca) falhar('the first line must be "## <title>"')
  const titulo = cabeca[1].trim()
  i += 1

  const inicioDoApelo = i
  while (i < linhas.length && !linhas[i].startsWith("<!--") && !linhas[i].startsWith("###")) i += 1
  const apelo = paragrafos(linhas.slice(inicioDoApelo, i))
  if (apelo.length === 0) falhar("no appeal under the title")

  const niveis = []
  let numero = 0
  for (;;) {
    saltarVazias()
    const nivel = /^<!--\s*tier:\s*(.+?)\s*-->$/.exec(linhas[i] ?? "")
    if (!nivel) break
    const nome = nivel[1]
    const subtitulo = SUBTITULOS_DOS_NIVEIS[nome]
    if (!subtitulo) falhar(`tier "${nome}" has no subtitle in SUBTITULOS_DOS_NIVEIS`)
    i += 1
    const funcoes = []
    for (;;) {
      saltarVazias()
      const funcao = /^### (.+)$/.exec(linhas[i] ?? "")
      if (!funcao || funcao[1].trim() === TITULO_DA_CANDIDATURA) break
      const descricao = (linhas[i + 1] ?? "").trim()
      if (!descricao || descricao.startsWith("You:")) falhar(`role "${funcao[1]}" has no description line`)
      const pago = (linhas[i + 2] ?? "").trim().startsWith(INICIO_DO_PAGO) ? (linhas[i + 2] ?? "").trim() : undefined
      const tu = /^You: (.+)$/.exec((linhas[i + (pago ? 3 : 2)] ?? "").trim())
      if (!tu) falhar(`role "${funcao[1]}" has no "You:" line`)
      numero += 1
      funcoes.push({ numero, titulo: funcao[1].trim(), descricao, ...(pago ? { pago } : {}), tu: tu[1] })
      i += pago ? 4 : 3
    }
    if (funcoes.length === 0) falhar(`tier "${nome}" has no roles`)
    niveis.push({ nome, subtitulo, funcoes })
  }
  if (niveis.length === 0) falhar("no tiers")

  saltarVazias()
  if ((linhas[i] ?? "").trim() !== `### ${TITULO_DA_CANDIDATURA}`) falhar(`"### ${TITULO_DA_CANDIDATURA}" must follow the last role`)
  i += 1
  const resto = linhas.slice(i)
  const itens = resto.filter((linha) => linha.startsWith("- ")).map((linha) => linha.slice(2).trim())
  const primeiroItem = resto.findIndex((linha) => linha.startsWith("- "))
  const ultimoItem = resto.length - 1 - [...resto].reverse().findIndex((linha) => linha.startsWith("- "))
  if (itens.length === 0) falhar("the application has no list")
  const [intro] = paragrafos(resto.slice(0, primeiroItem))
  const depois = paragrafos(resto.slice(ultimoItem + 1))
  if (!intro || depois.length === 0) falhar("the application needs an intro line and a closing note")
  const nota = depois[depois.length - 1]
  return {
    titulo,
    apelo,
    niveis,
    candidatura: { titulo: TITULO_DA_CANDIDATURA, intro, itens, paragrafos: depois.slice(0, -1), nota },
  }
}

export function gerarModulo(vagas) {
  return `/**
 * GENERATED by scripts/gerar-vagas.mjs from docs/vagas.md. Do not edit by hand.
 *
 * The volunteer roles page, its text word for word. Drawn by
 * \`screens/chat/Vagas.tsx\` in the "Join us" room of the official community.
 */
export interface Funcao {
  /** The rank by need, 1 to the number of roles, across all tiers. */
  numero: number
  titulo: string
  descricao: string
  /** The "This role is paid on results: ..." line, whole, when the role has one. */
  pago?: string
  /** The "You:" line, without "You: ". */
  tu: string
}

export interface Nivel {
  nome: string
  subtitulo: string
  funcoes: Funcao[]
}

export interface Vagas {
  titulo: string
  apelo: string[]
  niveis: Nivel[]
  candidatura: { titulo: string; intro: string; itens: string[]; paragrafos: string[]; nota: string }
}

export const VAGAS: Vagas = ${JSON.stringify(vagas, null, 2)}
`
}

export function gerarTudo() {
  return gerarModulo(lerVagas(readFileSync(CAMINHO_DO_TEXTO, "utf8")))
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  writeFileSync(CAMINHO_DO_MODULO, gerarTudo())
  console.log(`written ${CAMINHO_DO_MODULO}`)
}
