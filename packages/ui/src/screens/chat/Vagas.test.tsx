import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen, within } from "@testing-library/react"
import { strings } from "../../strings.js"
import { VAGAS } from "../../vagas/vagas.gen.js"
import { CORREIO_DAS_VAGAS, ligacaoParaCandidatura, PaginaDeVagas, Vagas } from "./Vagas.js"

afterEach(cleanup)

const funcoes = VAGAS.niveis.flatMap((nivel) => nivel.funcoes)

/** The query part of a mailto link, decoded. */
function pedido(href: string): { para: string; subject: string; body: string } {
  const url = new URL(href)
  return {
    para: decodeURIComponent(url.pathname),
    subject: url.searchParams.get("subject") ?? "",
    body: url.searchParams.get("body") ?? "",
  }
}

describe("the volunteer roles page (1.4.13)", () => {
  it("opens with the hero: the title as the page heading and the whole appeal", () => {
    render(<PaginaDeVagas vagas={VAGAS} />)
    expect(screen.getByRole("heading", { level: 1 }).textContent).toBe("Build the internet we were promised")
    for (const paragrafo of VAGAS.apelo) expect(screen.getByText(paragrafo)).toBeTruthy()
  })

  it("shows all 13 roles, each a card with its heading, description and You line", () => {
    render(<PaginaDeVagas vagas={VAGAS} />)
    const cartoes = screen.getAllByRole("article")
    expect(cartoes).toHaveLength(13)
    cartoes.forEach((cartao, indice) => {
      const funcao = funcoes[indice]!
      expect(within(cartao).getByRole("heading", { level: 3 }).textContent).toBe(funcao.titulo)
      expect(within(cartao).getByText(funcao.descricao)).toBeTruthy()
      const tu = cartao.querySelector(".vagas-tu")
      expect(tu?.textContent).toBe(`You: ${funcao.tu}`)
      // The rank: "#1" on screen, words for a screen reader.
      expect(cartao.querySelector(".vagas-posicao [aria-hidden]")?.textContent).toBe(`#${funcao.numero}`)
      expect(within(cartao).getByText(`Rank ${funcao.numero} of 13`)).toBeTruthy()
    })
  })

  it("the fundraising card carries the paid-on-results box, and no other card does", () => {
    render(<PaginaDeVagas vagas={VAGAS} />)
    const caixas = document.querySelectorAll(".vagas-pago")
    expect(caixas).toHaveLength(1)
    const cartao = caixas[0]?.closest("article")
    expect(cartao?.querySelector("h3")?.textContent).toBe("Financial advisors and fundraising")
    expect(caixas[0]?.querySelector("strong")?.textContent).toBe("Paid on results.")
    expect(caixas[0]?.textContent).toBe("Paid on results. A commission on the funds you bring in, agreed in writing before you start.")
    // Between the description and the You line.
    expect(caixas[0]?.previousElementSibling?.classList.contains("vagas-descricao")).toBe(true)
    expect(caixas[0]?.nextElementSibling?.classList.contains("vagas-tu")).toBe(true)
  })

  it("groups the cards in three tiers, each a labelled section with its subtitle", () => {
    render(<PaginaDeVagas vagas={VAGAS} />)
    for (const [indice, nivel] of VAGAS.niveis.entries()) {
      const seccao = screen.getByRole("region", { name: nivel.nome })
      expect(seccao.classList.contains(`vagas-nivel-${indice + 1}`)).toBe(true)
      expect(within(seccao).getByText(nivel.subtitulo)).toBeTruthy()
      expect(within(seccao).getAllByRole("article")).toHaveLength(nivel.funcoes.length)
      expect(within(seccao).getAllByRole("listitem")).toHaveLength(nivel.funcoes.length)
    }
  })

  it("each Apply opens a mail to Orwell with the subject Volunteer: <Role> and a short template", () => {
    render(<PaginaDeVagas vagas={VAGAS} />)
    for (const funcao of funcoes) {
      const botao = screen.getByRole("link", { name: `Apply: ${funcao.titulo}` })
      expect(botao.textContent).toBe("Apply")
      // No new window: the desktop app opens it in the mail program (`links-externos.ts`).
      expect(botao.getAttribute("target")).toBeNull()
      const { para, subject, body } = pedido(botao.getAttribute("href") ?? "")
      expect(para).toBe(CORREIO_DAS_VAGAS)
      expect(subject).toBe(`Volunteer: ${funcao.titulo}`)
      expect(body).toContain(`Role: ${funcao.titulo}`)
      expect(body).toMatch(/About me:/)
      expect(body).toMatch(/Links/)
    }
    expect(ligacaoParaCandidatura("Designers (UI/UX)")).toMatch(/^mailto:orwell\.eu@proton\.me\?subject=Volunteer%3A%20Designers%20\(UI%2FUX\)&body=/)
  })

  it("ends with How to apply, the address as a link, and the voluntary note", () => {
    render(<PaginaDeVagas vagas={VAGAS} />)
    const seccao = screen.getByRole("region", { name: "How to apply" })
    expect(within(seccao).getByRole("link", { name: CORREIO_DAS_VAGAS }).getAttribute("href")).toBe(`mailto:${CORREIO_DAS_VAGAS}`)
    expect(seccao.querySelector("p")?.textContent).toBe(VAGAS.candidatura.intro)
    expect(within(seccao).getAllByRole("listitem").map((item) => item.textContent)).toEqual(VAGAS.candidatura.itens)
    expect(seccao.querySelector(".vagas-nota")?.textContent).toBe(VAGAS.candidatura.nota)
    expect(VAGAS.candidatura.nota).toContain("When Orwell can offer paid, full-time roles, volunteers will be considered first.")
  })

  it("the room view is a region named for the room, and its text arrives in its own chunk", async () => {
    render(<Vagas />)
    const regiao = screen.getByRole("region", { name: strings.vagas.titulo })
    expect(regiao.classList.contains("vagas")).toBe(true)
    expect(await within(regiao).findAllByRole("article")).toHaveLength(13)
  })
})
