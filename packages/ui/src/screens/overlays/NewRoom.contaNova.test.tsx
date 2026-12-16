import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import userEvent from "@testing-library/user-event"
import type { EnclaveBridge } from "../../bridge.js"
import { BridgeContext } from "../../App.js"
import { strings } from "../../strings.js"
import { NewRoom } from "./NewRoom.js"

afterEach(cleanup)

/**
 * "New room" of a new account at its room cap (1.4.16, F21, context 5b): the sheet
 * is the same as always, and the refusal comes only after "Criar", with the time to
 * the end of the account's first 72 hours.
 */
const HORA = 3_600_000

function folha(erro: Error): React.JSX.Element {
  const bridge = {
    session: { contaNova: async () => ({ ate24h: Date.now() - HORA, ate72h: Date.now() + 30 * HORA, intervaloAte24hS: 30, intervaloAte72hS: 10 }) },
  } as unknown as EnclaveBridge
  return (
    <BridgeContext.Provider value={bridge}>
      <NewRoom
        onSubmit={async () => {
          throw erro
        }}
        onCancel={() => {}}
      />
    </BridgeContext.Provider>
  )
}

describe("NewRoom: a new account at its room cap (F21)", () => {
  it("before Criar, nothing; after it, the approved text with the time left, in the sheet", async () => {
    render(folha(new Error("this account created all the rooms it can", { cause: { max: 3, newAccount: true } })))
    expect(document.querySelector(".aviso-de-limite")).toBeNull()
    await userEvent.type(screen.getByPlaceholderText(strings.newRoom.namePlaceholder), "Geral 2")
    await userEvent.click(screen.getByRole("button", { name: strings.newRoom.create }))
    await waitFor(() => expect(document.querySelector(".aviso-de-limite")?.textContent).toContain("Poderás criar novas salas dentro de 2 dias."))
    expect(document.querySelector<HTMLElement>(".aviso-de-limite")!.title).toBe(strings.errors.codigo(925))
    expect(document.querySelector(".error")).toBeNull()
  })

  it("an old account's cap keeps its own error, as before", async () => {
    render(folha(new Error("this account created all the rooms it can", { cause: { max: 50, newAccount: false } })))
    await userEvent.type(screen.getByPlaceholderText(strings.newRoom.namePlaceholder), "Geral 2")
    await userEvent.click(screen.getByRole("button", { name: strings.newRoom.create }))
    await waitFor(() => expect(document.querySelector(".error")?.textContent).toContain("369"))
    expect(document.querySelector(".aviso-de-limite")).toBeNull()
  })
})
