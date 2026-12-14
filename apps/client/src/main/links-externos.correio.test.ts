import { readFileSync } from "node:fs"
import { fileURLToPath } from "node:url"
import { describe, expect, it } from "vitest"
import { correioDeOrwell, enderecoParaAbrirFora } from "./links-externos.js"

/**
 * The "Apply" buttons of the "Join us" room (1.4.13) are mail links to
 * Orwell's own address. The window navigates to them (no new window), and the
 * desktop app hands them to the mail program. Only that one address: a mail
 * link from a message still goes nowhere, as every other non-web scheme.
 */
describe("o correio das vagas", () => {
  it("passa um mailto para o endereço da Orwell, com assunto e corpo", () => {
    const url = "mailto:orwell.eu@proton.me?subject=Volunteer%3A%20QA%20testers&body=Role%3A%20QA%20testers"
    expect(correioDeOrwell(url)).toBe(url)
    expect(correioDeOrwell("mailto:orwell.eu@proton.me")).toBe("mailto:orwell.eu@proton.me")
  })

  it("recusa qualquer outro endereço, ou um segundo destinatário escondido", () => {
    for (const url of [
      "mailto:alguem@exemplo.pt",
      "mailto:orwell.eu@proton.me,mau@exemplo.pt",
      "mailto:orwell.eu@proton.me?cc=mau@exemplo.pt",
      "mailto:orwell.eu@proton.me?bcc=mau@exemplo.pt",
      "mailto:orwell.eu@proton.me?to=mau@exemplo.pt",
      "https://orwell.eu@proton.me",
      "isto não é um endereço",
    ]) {
      expect(correioDeOrwell(url), url).toBeNull()
    }
  })

  it("a regra dos links das mensagens não muda: mailto continua fora", () => {
    expect(enderecoParaAbrirFora("mailto:orwell.eu@proton.me")).toBeNull()
  })
})

describe("a janela principal", () => {
  /* The path is passed as a variable: see `toque.test.ts` in the interface. */
  const relativo = "./index.ts"
  const fonte = readFileSync(fileURLToPath(new URL(relativo, import.meta.url)), "utf8")

  it("trava a navegação e só passa ao programa de email o que `correioDeOrwell` leu", () => {
    expect(fonte).toMatch(
      /on\("will-navigate", \(event, url\) => \{\s*if \(url === window\.webContents\.getURL\(\)\) return\s*event\.preventDefault\(\)[\s\S]{0,200}?const correio = correioDeOrwell\(url\)\s*if \(correio\) void shell\.openExternal\(correio\)/,
    )
  })
})
