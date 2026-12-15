// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from "vitest"
import { guardarOrdemNoAparelho, lerOrdemNoAparelho, sementesDaOrdem } from "./ordemNoAparelho.js"
import { PREFERENCIA_ORDEM_DAS_COMUNIDADES } from "./ordemDasComunidades.js"

beforeEach(() => localStorage.clear())

describe("the rail order on this device (1.4.14)", () => {
  it("is kept at once, per account, with its time", () => {
    guardarOrdemNoAparelho("@a:s", "!x:s !y:s", 1000)
    guardarOrdemNoAparelho("@b:s", "!y:s", 2000)
    expect(lerOrdemNoAparelho("@a:s")).toEqual({ valor: "!x:s !y:s", at: 1000 })
    expect(lerOrdemNoAparelho("@b:s")).toEqual({ valor: "!y:s", at: 2000 })
    expect(lerOrdemNoAparelho("@c:s")).toBeNull()
  })

  it("becomes a seed for the account with that time; nothing without an account or a copy", () => {
    guardarOrdemNoAparelho("@a:s", "!x:s", 1000)
    expect(sementesDaOrdem("@a:s")).toEqual([{ chave: PREFERENCIA_ORDEM_DAS_COMUNIDADES, valor: "!x:s", at: 1000 }])
    expect(sementesDaOrdem(null)).toEqual([])
    expect(sementesDaOrdem("@z:s")).toEqual([])
  })

  it("anything malformed reads as none", () => {
    localStorage.setItem("enclave.ordemDasComunidades:@a:s", "{nao json")
    expect(lerOrdemNoAparelho("@a:s")).toBeNull()
    localStorage.setItem("enclave.ordemDasComunidades:@a:s", JSON.stringify({ valor: 3, at: 1 }))
    expect(lerOrdemNoAparelho("@a:s")).toBeNull()
    localStorage.setItem("enclave.ordemDasComunidades:@a:s", JSON.stringify({ valor: "x", at: -1 }))
    expect(lerOrdemNoAparelho("@a:s")).toBeNull()
  })
})
