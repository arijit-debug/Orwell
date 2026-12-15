import { describe, expect, it } from "vitest"
import { irmaosPorRepor } from "./irmaosPorRepor.js"

describe("irmaosPorRepor", () => {
  const novos = new Set(["novo"])
  it("a new device never seen here comes back, as in 1.3.20", () => {
    expect(irmaosPorRepor(["novo"], { device: undefined, provado: false }, novos, {})).toEqual(["novo"])
  })
  it("an old or seen device does not come back without its own proof", () => {
    expect(irmaosPorRepor(["velho"], { device: "velho", provado: false }, novos, {})).toEqual([])
    expect(irmaosPorRepor(["novo"], { device: "novo", provado: false }, novos, { novo: 1 })).toEqual([])
  })
  it("a device that signed its own request comes back whatever its age (Erro 612)", () => {
    expect(irmaosPorRepor(["velho"], { device: "velho", provado: true }, novos, { velho: 1 })).toEqual(["velho"])
  })
  it("the proof covers only the device that signed it", () => {
    expect(irmaosPorRepor(["velho", "outro"], { device: "velho", provado: true }, novos, { velho: 1, outro: 1 })).toEqual(["velho"])
  })
})
