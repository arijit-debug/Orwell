import { afterEach, describe, expect, it } from "vitest"
import { resolverProvaDeTrabalho, type DesafioDeTrabalho, type ProvaDeTrabalho } from "@enclave/protocol"
import { levantarServidor, CofreEmMemoria, type ServidorDeTeste } from "../../../apps/server/testes/cliente-de-teste.js"
import { ArmazemEmMemoria, Session, Vault } from "@enclave/client-core"

/**
 * The proof of work solved EARLY (1.4.16, F10b), with a real `Session` on a real
 * server.
 *
 * The create screen starts the proof when it opens, before the vault and the
 * identity exist. It asks the challenge with `desafioDeRegisto(servidor)` and
 * hands the proof back with `definirProvaDeTrabalho`. These tests prove, before
 * any screen code, that such a proof reaches `auth.finish` and creates the
 * account, with no change to `session.ts`.
 */

let servidor: ServidorDeTeste | undefined
const sessoes: Session[] = []
afterEach(async () => {
  for (const sessao of sessoes.splice(0)) sessao.disconnect()
  await servidor?.fechar()
  servidor = undefined
})

const TRABALHO = { trabalho: 2000, trabalhoNoPico: 2000, picoPorHora: 1000 }

/** A session with no vault contents yet, and a resolver that counts what the session solves by itself. */
function sessaoSemIdentidade(): { session: Session; vault: Vault; resolvidasPelaSessao: () => number } {
  const vault = new Vault(new CofreEmMemoria())
  let resolvidas = 0
  const session = new Session(vault, {
    armazem: new ArmazemEmMemoria(),
    resolverProva: async (desafio: DesafioDeTrabalho, aoProgresso?: (fraccao: number) => void): Promise<ProvaDeTrabalho> => {
      resolvidas++
      return resolverProvaDeTrabalho(desafio, { aoProgresso })
    },
  })
  sessoes.push(session)
  return { session, vault, resolvidasPelaSessao: () => resolvidas }
}

describe("1.4.16 F10b: the proof solved before the account exists", () => {
  it("a proof set before the identity exists is sent in auth.finish and the account is created", async () => {
    servidor = await levantarServidor({ travaoEmLoopback: true, provaDeTrabalho: TRABALHO })
    const { session, vault, resolvidasPelaSessao } = sessaoSemIdentidade()

    // The create screen: the server is known, nothing else is.
    const desafio = await session.desafioDeRegisto(servidor.casa)
    expect(desafio?.trabalho).toBe(2000)
    session.definirProvaDeTrabalho(await resolverProvaDeTrabalho(desafio!))

    // "Criar conta": the vault, the identity, the connection.
    await vault.create("frase-passe-de-teste")
    const identidade = await session.createIdentity(servidor.casa)
    await session.escolherSalaComum(false)
    await session.connect()

    expect(session.connection).toBe("online")
    expect(servidor.enclave.store.signingKeyOf(identidade.address)).toBeDefined()
    // The early proof was used: the session did not solve another one.
    expect(resolvidasPelaSessao()).toBe(0)
  })

  it("a proof for a used challenge is refused, and a new one is accepted", async () => {
    servidor = await levantarServidor({ travaoEmLoopback: true, provaDeTrabalho: TRABALHO })

    // The first account spends a challenge.
    const primeira = sessaoSemIdentidade()
    const desafio = await primeira.session.desafioDeRegisto(servidor.casa)
    const prova = await resolverProvaDeTrabalho(desafio!)
    primeira.session.definirProvaDeTrabalho(prova)
    await primeira.vault.create("frase-passe-de-teste")
    await primeira.session.createIdentity(servidor.casa)
    await primeira.session.escolherSalaComum(false)
    await primeira.session.connect()
    expect(primeira.session.connection).toBe("online")

    // A second account brings the same proof: the server refuses it, and the error is the one the gate knows.
    const segunda = sessaoSemIdentidade()
    segunda.session.definirProvaDeTrabalho(prova)
    await segunda.vault.create("frase-passe-de-teste")
    const identidade = await segunda.session.createIdentity(servidor.casa)
    await segunda.session.escolherSalaComum(false)
    await expect(segunda.session.connect()).rejects.toThrow("the account check did not pass")
    expect(servidor.enclave.store.signingKeyOf(identidade.address)).toBeUndefined()

    // The gate asks another challenge, solves it, and connects once more.
    const novo = await segunda.session.desafioDeRegisto(servidor.casa)
    segunda.session.definirProvaDeTrabalho(await resolverProvaDeTrabalho(novo!))
    await segunda.session.connect()
    expect(segunda.session.connection).toBe("online")
    expect(servidor.enclave.store.signingKeyOf(identidade.address)).toBeDefined()
    expect(segunda.resolvidasPelaSessao()).toBe(0)
  })
})
