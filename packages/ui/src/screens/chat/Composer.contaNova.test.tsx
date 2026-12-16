import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { useState, type ComponentProps } from "react"
import { Composer } from "./Composer.js"
import type { EnclaveBridge } from "../../bridge.js"
import { BridgeContext } from "../../App.js"
import { avisoDaContaNova } from "../../lib/avisoDaContaNova.js"
import { strings } from "../../strings.js"

afterEach(cleanup)

/**
 * A new account in the official community (1.4.16, F21). The founder's rule:
 * "Nunca aparece a quem não bateu no limite." Before any try, the box is the
 * same as an old account's; the approved text comes only with the refusal, in
 * the box, with the exact time left and the code in the title.
 */
const contaNova = vi.fn(async () => null)
const bridge = { social: { linkPreview: vi.fn().mockRejectedValue(new Error("não")) }, session: { contaNova } } as unknown as EnclaveBridge

const HORA = 3_600_000
/** 13 h 20 min left of the first day: "14 h", rounded up. 61 h left of the 72: "3 dias". */
const janela = (): ComponentProps<typeof Composer>["contaNova"] => ({
  ate24h: Date.now() + 13 * HORA + 20 * 60_000,
  ate72h: Date.now() + 61 * HORA,
  intervaloAte24hS: 30,
  intervaloAte72hS: 10,
})

function Caixa(props: Partial<ComponentProps<typeof Composer>>): React.JSX.Element {
  const [valor, setValor] = useState("")
  return (
    <BridgeContext.Provider value={bridge}>
      <Composer connection="online" value={valor} onChange={setValor} onSend={vi.fn()} {...props} />
    </BridgeContext.Provider>
  )
}

const caixa = (): HTMLTextAreaElement => document.querySelector<HTMLTextAreaElement>(".chat-composer textarea")!
const campoDeFicheiros = (): HTMLInputElement =>
  [...document.querySelectorAll<HTMLInputElement>('input[type="file"]')].find((campo) => !campo.accept)!
const avisos = (): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(".aviso-de-limite")]

describe("Composer: a new account's limits, only on refusal (F21)", () => {
  it("before any try, the box of a new account is the same as an old one's", () => {
    const { container: nova } = render(<Caixa contaNova={janela()} />)
    // The ids React makes per render are not the account's: they are set aside.
    const semIds = (html: string): string => html.replace(/[:«»_]r_?[0-9a-z]+_?[:«»_]/g, "id")
    const htmlNova = semIds(nova.innerHTML)
    cleanup()
    const { container: antiga } = render(<Caixa />)
    expect(htmlNova).toBe(semIds(antiga.innerHTML))
    expect([...antiga.querySelectorAll<HTMLInputElement>('input[type="file"]')].some((campo) => campo.disabled)).toBe(false)
  })

  it("a file tried in the first day: the approved text with the time left, nothing attached, code in the title", async () => {
    render(<Caixa contaNova={janela()} />)
    fireEvent.change(campoDeFicheiros(), { target: { files: [new File([new Uint8Array([1])], "a.txt", { type: "text/plain" })] } })
    await waitFor(() => expect(avisos()).toHaveLength(1))
    expect(avisos()[0]!.textContent).toContain("Poderás partilhar imagens, ficheiros e GIFs nesta comunidade dentro de 14 h.")
    expect(avisos()[0]!.title).toBe(strings.errors.codigo(921))
    expect(avisos()[0]!.textContent).not.toContain("921")
    expect(screen.getByRole("button", { name: strings.limitesDaConta.porque })).toBeTruthy()
    expect(document.querySelector(".composer-files")).toBeNull()
  })

  it("a link sent in the first day goes as text, and the box says so after the send", () => {
    const onSend = vi.fn()
    render(<Caixa contaNova={janela()} onSend={onSend} />)
    fireEvent.change(caixa(), { target: { value: "olha https://exemplo.pt/artigo" } })
    expect(avisos()).toHaveLength(0)
    expect(document.querySelector(".link-attach")).toBeNull()
    fireEvent.submit(caixa().form!)
    expect(onSend).toHaveBeenCalledWith("olha https://exemplo.pt/artigo")
    expect(avisos()[0]!.textContent).toContain(
      "A pré-visualização de links estará disponível dentro de 14 h. Até lá, os links serão apresentados como texto.",
    )
    expect(avisos()[0]!.title).toBe(strings.errors.codigo(922))
  })

  it("the common room held a message: the interval and the end of the phase, with See the limits", () => {
    render(<Caixa contaNova={janela()} ritmoDaContaNova={{ segundos: 30, ate: Date.now() + 17.5 * HORA }} />)
    expect(avisos()[0]!.textContent).toContain(
      "As contas recentes podem enviar uma mensagem a cada 30 segundos. Este limite termina dentro de 18 h.",
    )
    expect(screen.getByRole("button", { name: strings.limitesDaConta.consultar })).toBeTruthy()
    expect(avisos()[0]!.title).toBe(strings.errors.codigo(920))
  })

  it("a refusal before the send keeps the message in the box, with its action", () => {
    const onSend = vi.fn()
    const pedir = vi.fn()
    render(
      <Caixa
        onSend={onSend}
        antesDeEnviar={() => ({
          aviso: avisoDaContaNova("a new account starts a private conversation with a friend request"),
          accao: { rotulo: strings.limitesDaConta.pedirAmizade, fazer: pedir },
        })}
      />,
    )
    fireEvent.change(caixa(), { target: { value: "olá" } })
    expect(avisos()).toHaveLength(0)
    fireEvent.submit(caixa().form!)
    expect(onSend).not.toHaveBeenCalled()
    expect(caixa().value).toBe("olá")
    expect(avisos()[0]!.textContent).toContain("Para iniciares uma conversa privada, envia primeiro um pedido de amizade.")
    expect(avisos()[0]!.title).toBe(strings.errors.codigo(927))
    fireEvent.click(screen.getByRole("button", { name: strings.limitesDaConta.pedirAmizade }))
    expect(pedir).toHaveBeenCalledTimes(1)
  })

  it("an account without limits attaches and sends links as always, and never sees a sentence", async () => {
    render(<Caixa />)
    fireEvent.change(campoDeFicheiros(), { target: { files: [new File([new Uint8Array([1])], "a.txt", { type: "text/plain" })] } })
    await waitFor(() => expect(document.querySelector(".composer-files")).toBeTruthy())
    expect(avisos()).toHaveLength(0)
  })

  it("the limit over: nothing is said, the file goes in", async () => {
    render(<Caixa contaNova={{ ate24h: Date.now() - 1000, ate72h: Date.now() + HORA, intervaloAte24hS: 30, intervaloAte72hS: 10 }} />)
    fireEvent.change(campoDeFicheiros(), { target: { files: [new File([new Uint8Array([1])], "a.txt", { type: "text/plain" })] } })
    await waitFor(() => expect(document.querySelector(".composer-files")).toBeTruthy())
    expect(avisos()).toHaveLength(0)
  })
})
