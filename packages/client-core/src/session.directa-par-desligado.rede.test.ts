import { Session } from "@enclave/client-core"
import { generateIdentity } from "@enclave/protocol"
import { Gateway } from "../../../apps/server/src/gateway.js"
import { DIRECTA_A_ESPERA } from "./sessao/directaAEspera.js"
import { afterAll, afterEach, beforeAll, describe, expect, it, onTestFinished } from "vitest"
import {
  ate,
  Cliente,
  contasDeTeste,
  desligarContas,
  emparelharAparelho,
  levantarServidor,
  type ContaDeTeste,
  type ServidorDeTeste,
} from "../../../apps/server/testes/cliente-de-teste.js"

/**
 * Erro 612 on 1.4.13 (14/12/2026): the founder could not send a direct message
 * to a friend who was offline. The friend being offline must never stop a send.
 *
 * 612 is `#esperarSePerdeuAEstreia`: the server says the direct is ours and
 * already used, this device has no group for it, and it asks the members for a
 * seat. With the friend offline and no sibling online nobody can answer, and
 * `openDirect` threw. These are the ways a device gets there, each with the
 * friend offline, online, and with a sibling online.
 */

let servidor: ServidorDeTeste
const abertas: ContaDeTeste[] = []
const espera = { estreia: Session.ESPERA_DA_ESTREIA_MS, aCaminho: Session.ESPERA_PELO_WELCOME_A_CAMINHO_MS }

beforeAll(async () => {
  servidor = await levantarServidor()
  // Short waits: the cases measure who answers, not the clock.
  Session.ESPERA_DA_ESTREIA_MS = 3_000
  Session.ESPERA_PELO_WELCOME_A_CAMINHO_MS = 500
}, 30_000)

afterEach(() => {
  desligarContas(abertas.splice(0))
})

afterAll(async () => {
  Session.ESPERA_DA_ESTREIA_MS = espera.estreia
  Session.ESPERA_PELO_WELCOME_A_CAMINHO_MS = espera.aCaminho
  await servidor?.fechar()
})

async function contas(...nomes: string[]): Promise<ContaDeTeste[]> {
  const novas = await contasDeTeste(servidor, nomes)
  abertas.push(...novas)
  return novas
}

const texto = (body: string, id: string) => ({ t: "message" as const, body, sentAt: Date.now(), id: `directa-${id}` })
const leu = (conta: ContaDeTeste, canal: string, id: string): boolean =>
  conta.session.history(canal).some((m) => m.payload.t === "message" && (m.payload as { id?: string }).id === `directa-${id}`)

/** A used direct between Ana (who founded it) and Carla, both seated, then Carla offline. */
async function directaUsada(ana: ContaDeTeste, carla: ContaDeTeste): Promise<string> {
  const dm = await ana.session.openDirect(carla.address)
  await ate(() => carla.session.channels.includes(dm), "a Carla entra na directa", 30_000)
  await ana.session.send(dm, texto("olá", "m-0"))
  await ate(() => leu(carla, dm, "m-0"), "a Carla lê a primeira", 30_000)
  return dm
}

describe("uma directa com o par desligado", () => {
  it("nunca usada: abre e envia com a Carla desligada, e a Carla lê quando liga", async () => {
    const [ana, carla] = await contas("Ana", "Carla")
    carla!.session.disconnect()
    const dm = await ana!.session.openDirect(carla!.address)
    await ana!.session.send(dm, texto("estás aí?", "m-1"))
    await carla!.session.connect()
    await ate(() => leu(carla!, dm, "m-1"), "a Carla lê ao ligar", 60_000)
  }, 120_000)

  it("o aparelho esqueceu a directa (forgetChannel) e a Carla está ligada: volta a abrir", async () => {
    const [ana, carla] = await contas("Ana", "Carla")
    const dm = await directaUsada(ana!, carla!)
    await ana!.session.forgetChannel(dm)
    const mesma = await ana!.session.openDirect(carla!.address)
    expect(mesma).toBe(dm)
    await ana!.session.send(dm, texto("voltei", "m-2"))
    await ate(() => leu(carla!, dm, "m-2"), "a Carla lê", 30_000)
  }, 120_000)

  it("o aparelho esqueceu a directa e a Carla está desligada: abre, a mensagem espera e sai quando a Carla liga", async () => {
    const [ana, carla] = await contas("Ana", "Carla")
    const dm = await directaUsada(ana!, carla!)
    carla!.session.disconnect()
    await ana!.session.forgetChannel(dm)
    const mesma = await ana!.session.openDirect(carla!.address)
    expect(mesma).toBe(dm)
    // The send is held, not failed: the interface keeps it waiting (`useOutbox`).
    await expect(ana!.session.send(dm, texto("estás aí?", "m-3a"))).rejects.toThrow(DIRECTA_A_ESPERA)
    expect(ana!.session.seatsPending()).toContain(dm)
    expect(ana!.session.tipoDoCanal(dm)).toBe("directa")
    // Opening it again does not wait again: the direct already waits for Carla.
    const antes = Date.now()
    expect(await ana!.session.openDirect(carla!.address)).toBe(dm)
    expect(Date.now() - antes).toBeLessThan(1_000)
    await carla!.session.connect()
    await ate(() => ana!.session.channels.includes(dm), "a Ana volta à directa quando a Carla liga", 60_000)
    await ana!.session.send(dm, texto("voltei", "m-3"))
    await ate(() => leu(carla!, dm, "m-3"), "a Carla lê", 30_000)
  }, 180_000)

  /*
    The server's back-off (A-076) lets three seat requests go out per device and channel,
    then one per ten minutes. It counted the ones nobody heard: Ana's three were spent while
    Carla was away, the request sent when Carla came online was refused, and Ana waited for
    her next scheduled one (up to 30 min). Since 1.4.14 only a request somebody else heard counts.
  */
  it("a Carla liga muito depois, já com os pedidos de lugar da Ana gastos: a Ana volta na mesma, e a mensagem sai", async () => {
    const [ana, carla] = await contas("Ana", "Carla")
    const dm = await directaUsada(ana!, carla!)
    carla!.session.disconnect()
    await ana!.session.forgetChannel(dm)
    expect(await ana!.session.openDirect(carla!.address)).toBe(dm)
    // The back-off of the waiting seat fires while Carla is away (as the ten-minute pass does): a third request nobody hears.
    await ana!.session.sincronizarAgora()
    await new Promise((resolve) => setTimeout(resolve, 1_000))
    await carla!.session.connect()
    // Quickly: the request sent when Carla comes online is the one that seats Ana, not a later scheduled one.
    await ate(() => ana!.session.channels.includes(dm), "a Ana volta à directa quando a Carla liga", 20_000)
    await ana!.session.send(dm, texto("voltei tarde", "m-5"))
    await ate(() => leu(carla!, dm, "m-5"), "a Carla lê", 30_000)
  }, 180_000)

  /*
    The back-off spent by requests that WERE heard (a member online that does not answer):
    the request Ana sends when Carla comes online is refused, with `retryAfterMs`. Ana asks
    again at that time (`recuoDoLugar.ts`), not at her own back-off (a minute or more).
  */
  it("o pedido da Ana é travado pelo recuo do servidor: volta a pedir quando o servidor diz, e a Carla senta-a", async () => {
    const recuo = { seguidos: Gateway.PEDIDOS_SEGUIDOS, espera: Gateway.PEDIDO_EM_RECUO_MS }
    Gateway.PEDIDOS_SEGUIDOS = 1
    Gateway.PEDIDO_EM_RECUO_MS = 20_000
    onTestFinished(() => {
      Gateway.PEDIDOS_SEGUIDOS = recuo.seguidos
      Gateway.PEDIDO_EM_RECUO_MS = recuo.espera
    })
    const [ana, carla] = await contas("Ana", "Carla")
    const dm = await directaUsada(ana!, carla!)
    carla!.session.disconnect()
    // Somebody seated who hears the request and never answers it: the request counts for the back-off.
    const surdo = generateIdentity(servidor.casa)
    servidor.enclave.store.subscribe(dm, surdo.address)
    const ligSurdo = await Cliente.ligar(servidor.url, surdo)
    ligSurdo.enviar({ t: "channel.subscribe", channels: [dm] })
    await ligSurdo.ateAoPong()
    onTestFinished(() => ligSurdo.fechar())
    await ana!.session.forgetChannel(dm)
    expect(await ana!.session.openDirect(carla!.address)).toBe(dm)
    expect(ana!.session.channels).not.toContain(dm)
    await carla!.session.connect()
    // Inside the server's wait (20 s), and long before Ana's own next request (60 s).
    const demorou = await ate(() => ana!.session.channels.includes(dm), "a Ana volta à directa no fim do recuo", 40_000)
    expect(demorou).toBeLessThan(40_000)
    await ana!.session.send(dm, texto("depois do recuo", "m-6"))
    await ate(() => leu(carla!, dm, "m-6"), "a Carla lê", 30_000)
  }, 180_000)

  it("o telemóvel da Ana esqueceu a directa, a Carla desligada e o computador da Ana ligado: o irmão volta a sentá-lo", async () => {
    const [ana, carla] = await contas("Ana", "Carla")
    const dm = await directaUsada(ana!, carla!)
    const telemovel = await emparelharAparelho(ana!)
    abertas.push(telemovel)
    await ate(() => telemovel.session.channels.includes(dm), "o telemóvel na directa", 60_000)
    carla!.session.disconnect()
    // The phone counts as an old device: the 1.3.20 rule (new and never seen) does not cover it.
    const novo = Session.APARELHO_NOVO_S
    Session.APARELHO_NOVO_S = 0
    onTestFinished(() => {
      Session.APARELHO_NOVO_S = novo
    })
    await telemovel.session.forgetChannel(dm)
    const mesma = await telemovel.session.openDirect(carla!.address)
    expect(mesma).toBe(dm)
    // The computer is the member online: it seats its sibling, with Carla still offline.
    await ate(() => telemovel.session.channels.includes(dm), "o computador volta a sentar o telemóvel", 60_000)
    await telemovel.session.send(dm, texto("do telemóvel", "m-4"))
    await carla!.session.connect()
    await ate(() => leu(carla!, dm, "m-4"), "a Carla lê", 60_000)
  }, 180_000)

  it("um telemóvel emparelhado depois da directa, com o computador e a Carla desligados: abre a directa", async () => {
    const [ana, carla] = await contas("Ana", "Carla")
    const dm = await directaUsada(ana!, carla!)
    const telemovel = await emparelharAparelho(ana!)
    abertas.push(telemovel)
    // The main device goes before it seats the phone in the direct.
    ana!.session.disconnect()
    carla!.session.disconnect()
    const temia = telemovel.session.channels.includes(dm)
    const mesma = await telemovel.session.openDirect(carla!.address)
    expect(mesma).toBe(dm)
    await carla!.session.connect()
    await ate(() => telemovel.session.channels.includes(dm), `o telemóvel entra na directa (já tinha: ${temia})`, 60_000)
  }, 180_000)
})
