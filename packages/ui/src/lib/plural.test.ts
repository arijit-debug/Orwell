import { describe, expect, it } from "vitest"
import { plural } from "./plural.js"

/** The three Polish forms: 1 / 2-4 except 12-14 / everything else. */
describe("plural (Polish)", () => {
  const forma = (n: number): string => plural(n, "pokój", "pokoje", "pokoi")

  it.each([
    [0, "pokoi"],
    [1, "pokój"],
    [2, "pokoje"],
    [4, "pokoje"],
    [5, "pokoi"],
    [11, "pokoi"],
    [12, "pokoi"],
    [14, "pokoi"],
    [21, "pokoi"],
    [22, "pokoje"],
    [25, "pokoi"],
    [101, "pokoi"],
    [112, "pokoi"],
  ])("%i → %s", (n, esperada) => {
    expect(forma(n)).toBe(esperada)
  })

  it("102-104 go back to `few`, 113 does not", () => {
    expect(forma(102)).toBe("pokoje")
    expect(forma(104)).toBe("pokoje")
    expect(forma(113)).toBe("pokoi")
  })

  it("a fraction reads with `few`, and the sign does not count", () => {
    expect(forma(1.5)).toBe("pokoje")
    expect(forma(-1)).toBe("pokój")
    expect(forma(-3)).toBe("pokoje")
  })
})
