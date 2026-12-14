import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { LimitesDaContaNova } from "./LimitesDaContaNova.js"
import { strings } from "../strings.js"

afterEach(cleanup)

const HORA = 60 * 60 * 1000

describe("the sheet of new-account limits (1.4.13)", () => {
  it("lists each limit with when it ends, and closes", () => {
    const agora = Date.now()
    const conta = { ate24h: agora + 23 * HORA, ate72h: agora + 71 * HORA, intervaloAte24hS: 30, intervaloAte72hS: 10 }
    const onFechar = vi.fn()
    render(<LimitesDaContaNova conta={conta} onFechar={onFechar} />)
    expect(screen.getByRole("dialog", { name: strings.contaNova.limitesTitulo })).toBeTruthy()
    const itens = screen.getAllByRole("listitem").map((item) => item.textContent)
    expect(itens).toHaveLength(7)
    expect(itens[0]).toBe("Imagens, ficheiros e GIFs na comunidade oficial: podes enviá-los daqui a 23 horas.")
    fireEvent.click(screen.getByRole("button", { name: strings.common.close }))
    expect(onFechar).toHaveBeenCalled()
  })
})
