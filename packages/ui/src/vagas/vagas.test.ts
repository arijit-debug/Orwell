import { readFileSync } from "node:fs"
import { describe, expect, it } from "vitest"
import {
  CAMINHO_DO_MODULO,
  CAMINHO_DO_TEXTO,
  gerarTudo,
  lerVagas,
  // @ts-expect-error plain JavaScript script, no declarations: it is run by
  // `node scripts/gerar-vagas.mjs` and it does not go into any compilation.
} from "../../../../scripts/gerar-vagas.mjs"
import { VAGAS } from "./vagas.gen.js"

const texto = readFileSync(CAMINHO_DO_TEXTO as string, "utf8")

/** Every word of the approved text, as the page holds it, with the markdown marks taken off. */
function palavrasDoTexto(): string[] {
  return texto
    .split("\n")
    .filter((linha) => !linha.startsWith("<!--"))
    .map((linha) => linha.replace(/^#{2,3} /, "").replace(/^- /, ""))
    .join(" ")
    .split(/\s+/)
    .filter(Boolean)
}

function palavrasDaPagina(): string[] {
  const partes = [
    VAGAS.titulo,
    ...VAGAS.apelo,
    ...VAGAS.niveis.flatMap((nivel) => nivel.funcoes.flatMap((f) => [f.titulo, f.descricao, ...(f.pago ? [f.pago] : []), `You: ${f.tu}`])),
    VAGAS.candidatura.titulo,
    VAGAS.candidatura.intro,
    ...VAGAS.candidatura.itens,
    ...VAGAS.candidatura.paragrafos,
    VAGAS.candidatura.nota,
  ]
  return partes.join(" ").split(/\s+/).filter(Boolean)
}

describe("as vagas geradas (1.4.13)", () => {
  it("estão em dia com docs/vagas.md", () => {
    expect(readFileSync(CAMINHO_DO_MODULO as string, "utf8"), "corre: node scripts/gerar-vagas.mjs").toBe(gerarTudo())
  })

  it("trazem o texto aprovado palavra a palavra, pela mesma ordem, sem acrescentar nada", () => {
    expect(palavrasDaPagina()).toEqual(palavrasDoTexto())
  })

  it("13 roles in 3 tiers, ranked #1 to #13 by need", () => {
    expect(VAGAS.niveis.map((nivel) => [nivel.nome, nivel.subtitulo, nivel.funcoes.length])).toEqual([
      ["Needed most", "Where help changes the most, right now.", 5],
      ["Needed soon", "The next things that hold Orwell back.", 4],
      ["Always welcome", "Valuable at any time.", 4],
    ])
    const funcoes = VAGAS.niveis.flatMap((nivel) => nivel.funcoes)
    expect(funcoes.map((f) => f.numero)).toEqual(Array.from({ length: 13 }, (_, i) => i + 1))
    expect(funcoes.map((f) => f.titulo)).toEqual([
      "Developers",
      "Financial advisors and fundraising",
      "Security and cryptography reviewers",
      "QA testers",
      "Mobile developers (iOS and Android)",
      "Translators",
      "Community moderators",
      "Designers (UI/UX)",
      "Legal advisors",
      "Infrastructure and self-hosting",
      "Marketing, social media and video",
      "Writers and documentation",
      "Accessibility testers",
    ])
  })

  it("fundraising alone is paid on results, in its own line", () => {
    const funcoes = VAGAS.niveis.flatMap((nivel) => nivel.funcoes)
    expect(funcoes.filter((f) => f.pago).map((f) => [f.numero, f.titulo, f.pago])).toEqual([
      [2, "Financial advisors and fundraising", "This role is paid on results: a commission on the funds you bring in, agreed in writing before you start."],
    ])
    expect(funcoes[1]?.descricao).toContain("sponsorships,")
  })

  it("the voluntary note is the last paragraph", () => {
    expect(VAGAS.candidatura.nota).toMatch(/^All roles are voluntary and unpaid for now, except fundraising, which is paid on results\./)
    expect(VAGAS.candidatura.itens).toHaveLength(3)
  })

  it("recusa um texto fora da forma em vez de o adivinhar", () => {
    expect(() => lerVagas("## T\n\nA.\n\n<!-- tier: Needed most -->\n### X\nY.\n\n### How to apply\nW:\n- a\n\nN.\n")).toThrow(/You:/)
    expect(() => lerVagas("## T\n\nA.\n\n<!-- tier: Unknown -->\n### X\nY.\nYou: z\n")).toThrow(/subtitle/)
  })
})
