import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import { strings } from "../../strings.js"
import { NewRoom } from "./NewRoom.js"

afterEach(cleanup)

/**
 * The "Join us" room (1.4.13): a layout the founder of the official community
 * picks in New room. It leaves as a TEXT room with `layout: "vagas"`, so an
 * older app reads a text room, and born read-only for everyone, so an older app
 * that draws it as chat still has no writing bar there.
 */
describe('o tipo "Join us" em Nova sala', () => {
  it("só aparece onde é oferecido (a comunidade oficial)", () => {
    render(<NewRoom onSubmit={async () => {}} onCancel={() => {}} cargos={[]} />)
    expect(screen.queryByRole("button", { name: strings.newRoom.kindVagas })).toBeNull()
  })

  it('sai como sala de texto com layout vagas, só de leitura, e com o nome sugerido "Join us"', async () => {
    const dito: Record<string, unknown>[] = []
    render(<NewRoom onSubmit={async (next) => void dito.push(next)} onCancel={() => {}} cargos={[]} comVagas />)

    await userEvent.click(screen.getByRole("button", { name: strings.newRoom.kindVagas }))
    expect(screen.getByText(strings.newRoom.vagasNote)).toBeTruthy()
    expect((screen.getByPlaceholderText(strings.newRoom.namePlaceholder) as HTMLInputElement).value).toBe("Join us")
    await userEvent.click(screen.getByRole("button", { name: strings.newRoom.create }))

    expect(dito).toHaveLength(1)
    expect(dito[0]).toMatchObject({
      name: "Join us",
      kind: "text",
      layout: "vagas",
      soLeitura: { soLeitura: true, quemEscreve: [] },
    })
  })

  it("não apaga um nome já escrito", async () => {
    const dito: Record<string, unknown>[] = []
    render(<NewRoom onSubmit={async (next) => void dito.push(next)} onCancel={() => {}} cargos={[]} comVagas />)
    await userEvent.type(screen.getByPlaceholderText(strings.newRoom.namePlaceholder), "Volunteers")
    await userEvent.click(screen.getByRole("button", { name: strings.newRoom.kindVagas }))
    await userEvent.click(screen.getByRole("button", { name: strings.newRoom.create }))
    expect(dito[0]).toMatchObject({ name: "Volunteers", layout: "vagas" })
  })
})
