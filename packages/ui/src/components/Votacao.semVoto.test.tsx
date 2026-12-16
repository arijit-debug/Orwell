import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { strings } from "../strings.js"
import { apurar, votosDe } from "../lib/votacoes.js"
import type { ChatMessage } from "../types.js"
import { SemVotoContext } from "./semVoto.js"
import { avisoDaContaNova } from "../lib/avisoDaContaNova.js"
import { Votacao } from "./Votacao.js"

/** Only accounts created 5 days ago or more vote (17/11/2026). */
afterEach(cleanup)

const DIA = 86_400_000
const VOTACAO = { question: "Jantar na sexta?", options: ["Sim", "Não"] }

describe("an account younger than 5 days (F21)", () => {
  const recusa = () => avisoDaContaNova("a new account votes in polls later", { tempo: "3 dias" })

  it("sees the options as an older account does: on, and no sentence", () => {
    render(
      <SemVotoContext.Provider value={recusa}>
        <Votacao votacao={VOTACAO} apuramento={apurar(new Map(), 2, "@nova:s")} nameFor={(a) => a} onVote={vi.fn()} />
      </SemVotoContext.Provider>,
    )
    expect((screen.getByRole("button", { name: strings.votacao.votarEm("Sim") }) as HTMLButtonElement).disabled).toBe(false)
    expect(document.querySelector(".aviso-de-limite")).toBeNull()
  })

  it("a tap is refused: the vote does not leave, and the text comes next to the options", async () => {
    const onVote = vi.fn()
    render(
      <SemVotoContext.Provider value={recusa}>
        <Votacao votacao={VOTACAO} apuramento={apurar(new Map(), 2, "@nova:s")} nameFor={(a) => a} onVote={onVote} />
      </SemVotoContext.Provider>,
    )
    await userEvent.click(screen.getByRole("button", { name: strings.votacao.votarEm("Sim") }))
    expect(onVote).not.toHaveBeenCalled()
    const aviso = document.querySelector<HTMLElement>(".votacao .aviso-de-limite")!
    expect(aviso.textContent).toContain("Poderás participar em votações dentro de 3 dias.")
    expect(aviso.title).toBe(strings.errors.codigo(926))
  })

  it("with no reason, the options vote as always", () => {
    const onVote = vi.fn()
    render(<Votacao votacao={VOTACAO} apuramento={apurar(new Map(), 2, "@a:s")} nameFor={(a) => a} onVote={onVote} />)
    fireEvent.click(screen.getByRole("button", { name: strings.votacao.votarEm("Sim") }))
    expect(onVote).toHaveBeenCalledWith(0)
    expect(document.querySelector(".aviso-de-limite")).toBeNull()
  })
})

describe("a contagem só leva os votos de contas com 5 dias no instante do voto", () => {
  const criada: Record<string, number> = { "@velha:s": 0, "@quase:s": 10 * DIA, "@cinco:s": 10 * DIA }
  const voto = (sender: string, at: number, opcao: number): ChatMessage =>
    ({ channel: "!c:s", seq: at, sender, payload: { t: "post.reaction", target: "v1", vote: opcao, at } }) as unknown as ChatMessage
  const podeContar = (quem: string, at: number): boolean => criada[quem] !== undefined && at - criada[quem]! >= 5 * DIA

  it("4 dias e 23 horas não conta; 5 dias conta; e a de 4 dias não entra na lista de quem votou", () => {
    const votos = votosDe(
      [voto("@velha:s", 20 * DIA, 0), voto("@quase:s", 10 * DIA + 5 * DIA - 3_600_000, 1), voto("@cinco:s", 15 * DIA, 1)],
      undefined,
      podeContar,
    )
    const escolhas = votos.get("v1")
    expect([...(escolhas?.keys() ?? [])].sort()).toEqual(["@cinco:s", "@velha:s"])
    const apuramento = apurar(escolhas, 2, null)
    expect(apuramento.total).toBe(2)
    expect(apuramento.porOpcao[1]).toEqual(["@cinco:s"])
  })

  it("um voto novo recusado não apaga o voto anterior válido da mesma pessoa", () => {
    const votos = votosDe([voto("@cinco:s", 15 * DIA, 0), voto("@desconhecida:s", 16 * DIA, 1)], undefined, podeContar)
    expect([...(votos.get("v1")?.entries() ?? [])]).toEqual([["@cinco:s", 0]])
  })
})
