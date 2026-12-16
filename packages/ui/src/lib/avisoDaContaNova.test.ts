import { describe, expect, it } from "vitest"
import { strings } from "../strings.js"
import { avisoDaContaNova, AVISOS_DA_CONTA_NOVA, recusaDaNovaComunidade, tempoQueFalta } from "./avisoDaContaNova.js"

/** The new-account refusals (1.4.16, F21): exact time, approved text, code only in the title. */
describe("tempoQueFalta", () => {
  it("minutes under an hour, hours under a day, days from there; always rounded up", () => {
    expect(tempoQueFalta(30_000)).toBe(strings.limitesDaConta.minutos(1))
    expect(tempoQueFalta(59 * 60_000)).toBe(strings.limitesDaConta.minutos(59))
    expect(tempoQueFalta(60 * 60_000)).toBe(strings.limitesDaConta.horas(1))
    expect(tempoQueFalta(17.2 * 3_600_000)).toBe(strings.limitesDaConta.horas(18))
    expect(tempoQueFalta(24 * 3_600_000)).toBe(strings.limitesDaConta.dias(1))
    expect(tempoQueFalta(47 * 3_600_000)).toBe(strings.limitesDaConta.dias(2))
  })
})

describe("avisoDaContaNova", () => {
  it("the approved text, with the time, and the code only in the title", () => {
    const aviso = avisoDaContaNova("a new account shares images, files and gifs here later", { tempo: "14 h" })
    expect(aviso.texto).toContain("14 h")
    expect(aviso.texto).not.toMatch(/92\d/)
    expect(aviso.titulo).toBe(strings.errors.codigo(921))
  })

  it("every notice has its own code in the 920 block, and 923 stays free for 1.4.17", () => {
    const codigos = AVISOS_DA_CONTA_NOVA.map((chave) => Number(avisoDaContaNova(chave, { tempo: "1 h", segundos: 30 }).titulo.replace(/\D/g, "")))
    expect(codigos).toEqual([920, 921, 922, 924, 925, 926, 927])
  })
})

describe("recusaDaNovaComunidade (context 5a)", () => {
  const agora = 1_000_000_000_000
  const conta = { ate72h: agora + 40 * 3_600_000 }
  it("at the cap of a new account: the approved text with the time to the end of its 72 hours", () => {
    const recusa = recusaDaNovaComunidade({ criados: 2, maximo: 2, contaNova: true }, conta, agora)
    expect(recusa?.texto).toBe("Poderás criar novas comunidades dentro de 2 dias.")
    expect(recusa?.titulo).toBe(strings.errors.codigo(924))
  })
  it("under the cap, an old account's cap, no window or a window over: no refusal here", () => {
    expect(recusaDaNovaComunidade({ criados: 1, maximo: 2, contaNova: true }, conta, agora)).toBeNull()
    expect(recusaDaNovaComunidade({ criados: 9, maximo: 9, contaNova: false }, conta, agora)).toBeNull()
    expect(recusaDaNovaComunidade({ criados: 2, maximo: 2, contaNova: true }, null, agora)).toBeNull()
    expect(recusaDaNovaComunidade({ criados: 2, maximo: 2, contaNova: true }, { ate72h: agora - 1 }, agora)).toBeNull()
  })
})
