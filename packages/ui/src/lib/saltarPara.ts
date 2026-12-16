/**
 * "Go to" (Mod+K, 1.4.16): the places this account can jump to, and the
 * order they show in.
 *
 * **Nothing leaves the device.** Every candidate is read from the vault of
 * this device (communities, the rooms it sees, direct conversations,
 * friends), and the text typed in the field is only compared here. It is
 * never sent, never stored, never logged.
 */

import { DEFAULT_ROOM } from "@enclave/protocol"
import type { ChannelRoom, EnclaveBridge } from "../bridge.js"
import { categoriaVisivel, type QuemVe } from "../screens/chat/categorias.js"
import { nomeDaSalaNoEcra } from "./nomesDeOrigem.js"

export type TipoDeDestino = "sala" | "comunidade" | "pessoa"

export interface Destino {
  tipo: TipoDeDestino
  /** Unique among the candidates, and stable: the recent list keeps these. */
  chave: string
  /** The name as the screen shows it. */
  nome: string
  /** The community. For a person, the direct conversation, or "" when there is none yet. */
  canal: string
  /** A room: its id in the community. */
  room?: string
  /** A private room (1.4.0): its own group, which is what opens. */
  privada?: string
  /** A room: the name of its community, said next to the room's. */
  comunidade?: string
  /** A person: the address. */
  pessoa?: string
}

/** The most lines the list shows. */
export const MAXIMO_DE_DESTINOS = 50
/** The most recent places kept in memory (never on disk). */
export const MAXIMO_DE_RECENTES = 8

export const chaveDoSaltoSala = (canal: string, room: string): string => `s:${canal}:${room}`
export const chaveDoSaltoComunidade = (canal: string): string => `c:${canal}`
export const chaveDoSaltoPessoa = (morada: string): string => `p:${morada}`

/** Accents and case do not count: "camara" finds "Câmara". */
export function dobrar(texto: string): string {
  return texto.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase()
}

/**
 * Where the text is in the name: 0 at the start, 1 at the start of a word,
 * 2 in the middle of a word, `null` when it is not there.
 */
function posto(nome: string, texto: string): 0 | 1 | 2 | null {
  if (nome.startsWith(texto)) return 0
  let melhor: 1 | 2 | null = null
  let onde = nome.indexOf(texto, 1)
  while (onde !== -1) {
    if (!/[\p{L}\p{N}]/u.test(nome[onde - 1] ?? "")) return 1
    melhor = 2
    onde = nome.indexOf(texto, onde + 1)
  }
  return melhor
}

/**
 * The lines for a text.
 *
 * Empty text: the recent places, the last first, and only those that are
 * still candidates (a room that stopped being visible does not come back
 * through the recent list). Otherwise: the name that starts with the text,
 * then a word that starts with it, then the text in the middle. Inside each
 * rank, the order the candidates came in (the rail's order).
 */
export function procurarDestinos(destinos: readonly Destino[], texto: string, recentes: readonly string[]): Destino[] {
  const procura = dobrar(texto.trim())
  if (procura === "") {
    const porChave = new Map(destinos.map((destino) => [destino.chave, destino]))
    return recentes.flatMap((chave) => porChave.get(chave) ?? []).slice(0, MAXIMO_DE_RECENTES)
  }
  const postos: { destino: Destino; posto: number; ordem: number }[] = []
  destinos.forEach((destino, ordem) => {
    const p = posto(dobrar(destino.nome), procura)
    if (p !== null) postos.push({ destino, posto: p, ordem })
  })
  postos.sort((a, b) => a.posto - b.posto || a.ordem - b.ordem)
  return postos.slice(0, MAXIMO_DE_DESTINOS).map((entrada) => entrada.destino)
}

/**
 * The rooms this account sees: the same cut the sidebar makes (`useRooms`).
 * A room in a category restricted to roles this account does not have is
 * out. The default room never hides. With nobody identified, nothing hides.
 */
export function salasQueVe(
  salas: readonly ChannelRoom[],
  categorias: readonly { category: string; roles?: readonly string[] | undefined }[],
  quemVe: QuemVe | undefined,
): ChannelRoom[] {
  if (!quemVe) return [...salas]
  const papeisDe = new Map(categorias.map((entrada) => [entrada.category, entrada.roles]))
  return salas.filter((sala) => sala.room === DEFAULT_ROOM.room || categoriaVisivel(papeisDe.get(sala.category), quemVe))
}

/** One community, as "go to" reads it: its name and the rooms this account sees. */
export interface ComunidadeDoSalto {
  canal: string
  nome: string
  salas: readonly ChannelRoom[]
}

/** One person: a direct conversation, a friend, or both. */
export interface PessoaDoSalto {
  morada: string
  nome: string
  directa: string | null
}

/** Every candidate: each community, then its rooms, then the people. */
export function destinosDoAparelho({ comunidades, pessoas }: { comunidades: readonly ComunidadeDoSalto[]; pessoas: readonly PessoaDoSalto[] }): Destino[] {
  const destinos: Destino[] = []
  for (const { canal, nome, salas } of comunidades) {
    destinos.push({ tipo: "comunidade", chave: chaveDoSaltoComunidade(canal), nome, canal })
    for (const sala of salas) {
      destinos.push({
        tipo: "sala",
        chave: chaveDoSaltoSala(canal, sala.room),
        nome: nomeDaSalaNoEcra(sala.room, sala.name),
        canal,
        room: sala.room,
        comunidade: nome,
        ...(sala.privada ? { privada: sala.privada } : {}),
      })
    }
  }
  const vistas = new Set<string>()
  for (const { morada, nome, directa } of pessoas) {
    if (vistas.has(morada)) continue
    vistas.add(morada)
    destinos.push({ tipo: "pessoa", chave: chaveDoSaltoPessoa(morada), nome, canal: directa ?? "", pessoa: morada })
  }
  return destinos
}

/**
 * The rooms of one community that this account sees, from the vault of this
 * device: the open rooms, the private rooms drawn with it, minus what a
 * restricted category hides. The default room is there even before anyone
 * publishes it, as in the sidebar, unless it was closed.
 */
export function salasDoAparelho(bridge: EnclaveBridge, canal: string, eu: string | null): ChannelRoom[] {
  const canais = bridge.channels
  const abertas = canais.rooms?.(canal) ?? []
  const privadas = (canais.privadas?.salas(canal) ?? []).map(({ filho, ...sala }): ChannelRoom => ({ ...sala, privada: filho }))
  const temOmissao =
    abertas.some((sala) => sala.room === DEFAULT_ROOM.room) ||
    (canais.closedRooms?.(canal) ?? []).some((sala) => sala.room === DEFAULT_ROOM.room)
  const omissao: ChannelRoom[] = temOmissao
    ? []
    : [{ room: DEFAULT_ROOM.room, name: DEFAULT_ROOM.name, category: "", kind: "text", position: DEFAULT_ROOM.position }]
  const categorias = (canais.categories?.(canal) ?? []).filter((categoria) => categoria.removed !== true)
  const quemVe = eu ? { papeis: canais.rolesFor?.(canal, eu) ?? [], administra: canais.mayEdit?.(canal) ?? false } : undefined
  return salasQueVe([...omissao, ...abertas, ...privadas], categorias, quemVe)
}
