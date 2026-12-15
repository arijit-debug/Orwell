/*
  Which of our own leaves a sibling may seat again in a channel (1.3.20, and
  Erro 612 of 14/12/2026). See `Session.#repararAparelhosDaConta`.

  The 1.3.20 rule: only the leaf of a device added to the manifest in the last
  day and never seen in this channel. An older sibling never leaves this way,
  because a request without a name or a proof could come from anyone, and the
  healthy leaf of a device that is merely offline must stay.

  The rule missed one case. A device that lost a channel (forgot it, a restored
  vault) is neither new nor unseen, so its siblings never seated it again: with
  the other person offline, a direct stayed closed until they came back (Erro
  612). That device signs its own request (`provado`, 1.3.26): its key, checked
  against its own leaf, says its seat stopped working. Then that leaf, and only
  that leaf, is seated again, whatever its age. It is what the other people in
  the channel already do with the same request (`#reseat`).
*/

export function irmaosPorRepor(
  mortas: readonly string[],
  pedido: { device: string | undefined; provado: boolean },
  novos: ReadonlySet<string>,
  vistos: Readonly<Record<string, unknown>>,
): string[] {
  return mortas.filter(
    (aparelho) => (pedido.provado && aparelho === pedido.device) || (vistos[aparelho] === undefined && novos.has(aparelho)),
  )
}
