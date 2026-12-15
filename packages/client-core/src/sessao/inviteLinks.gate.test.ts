import { addMembers, addressAtLeaf, createChannel, decodeKeyPackage, generateKeyPackages, type GroupSession } from "@enclave/crypto"
import { EXTENSAO_LIGACAO_DE_CONVITE, generateIdentity, parseServerName, toBase64 } from "@enclave/protocol"
import { describe, expect, it } from "vitest"
import { portaoDasLigacoes } from "./inviteLinks.js"
import { staleLeaves } from "./leafRenewal.js"

const HOME = parseServerName("enclave.test")

/** A copy of the group where `address`'s leaves are written as an older client writes them: without the capability. */
function comoClienteAntigo(grupo: GroupSession, address: string): GroupSession {
  const arvore = structuredClone(grupo.state.ratchetTree)
  for (let folha = 0; folha * 2 < arvore.length; folha++) {
    const no = arvore[folha * 2]
    if (no?.nodeType !== "leaf" || addressAtLeaf(arvore, folha) !== address) continue
    no.leaf.capabilities.extensions = no.leaf.capabilities.extensions.filter((e) => e !== EXTENSAO_LIGACAO_DE_CONVITE)
  }
  return { ...grupo, state: { ...grupo.state, ratchetTree: arvore } }
}

describe("invite-link gate (L-T24)", () => {
  it("open with every leaf new; closed when an administrator's leaf lacks the capability; a plain member's old leaf does not close it", async () => {
    const fundador = generateIdentity(HOME)
    const admin = generateIdentity(HOME)
    const membro = generateIdentity(HOME)
    let grupo = await createChannel(fundador, "!g:enclave.test")
    for (const quem of [admin, membro]) {
      const [kp] = await generateKeyPackages(quem, 1)
      grupo = (await addMembers(grupo, [decodeKeyPackage(kp!.wire)])).session
    }
    const manda = (a: string) => a === fundador.address || a === admin.address
    expect(portaoDasLigacoes(grupo, manda)).toBe(true)
    expect(portaoDasLigacoes(comoClienteAntigo(grupo, admin.address), manda)).toBe(false)
    expect(portaoDasLigacoes(comoClienteAntigo(grupo, fundador.address), manda)).toBe(false)
    expect(portaoDasLigacoes(comoClienteAntigo(grupo, membro.address), manda)).toBe(true)
  })

  it("names the leaves that close the gate, by account and device (Error 384 and Error 393)", async () => {
    const fundador = generateIdentity(HOME)
    const admin = generateIdentity(HOME)
    const membro = generateIdentity(HOME)
    let grupo = await createChannel(fundador, "!g:enclave.test")
    for (const quem of [admin, membro]) {
      const [kp] = await generateKeyPackages(quem, 1)
      grupo = (await addMembers(grupo, [decodeKeyPackage(kp!.wire)])).session
    }
    const manda = (a: string) => a === fundador.address || a === admin.address
    expect(staleLeaves(grupo, manda)).toEqual([])
    const antigos = staleLeaves(comoClienteAntigo(comoClienteAntigo(grupo, admin.address), membro.address), manda)
    expect(antigos).toEqual([{ address: admin.address, device: toBase64(admin.deviceSigningPublicKey) }])
  })
})
