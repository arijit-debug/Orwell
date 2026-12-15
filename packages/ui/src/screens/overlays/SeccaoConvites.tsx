import { useCallback, useEffect, useId, useState } from "react"
import type { AparelhoDaConta, EnclaveBridge, ExploreBridge, ExploreState, InviteLinkInfo } from "../../bridge.js"
import { useConfirmar } from "../../hooks/useConfirmar.js"
import { strings, traduzirErro, translateError } from "../../strings.js"
import { localeDaLingua } from "../../lib/format.js"
import { nomeDoAparelho } from "../../lib/nomeDoAparelho.js"

/** The core's refusal when the old device is one of this account's (Error 393): `cause.devices` has the device keys. */
const APARELHO_ANTIGO = "a device of this account cannot check invite links yet"

/**
 * The Invites tab of a community's properties (1.4.9): invite links that work with nobody
 * online, and the community's place in Explore. Shown only to its founder and administrators
 * (`canManage`, by this device's state). The confirmation before a listing goes public is
 * `strings.explore.confirmTitle`, `confirmPoints` and `confirmCheck`, one place, so its wording can
 * change there. Make public stays off until the box is ticked (1.4.13).
 *
 * Error 393: a device of this account still says it runs an older Orwell, so the
 * invite-link gate is closed. The message names the device, and "Revoke" under it is the
 * same question and the same removal as Settings, Devices. After it, the person presses
 * the button again.
 */
export function SeccaoConvites({
  channel,
  explore,
  exploreOn,
  description,
  devices,
}: {
  channel: string
  explore: ExploreBridge
  /** The server announces Explore: the Explore part shows. Invite links show either way. */
  exploreOn: boolean
  /** The community's own description, to prefill the listing's. */
  description?: string | undefined
  /** The devices of this account and their removal (`bridge.pairing`), to name and revoke the old one of Error 393. */
  devices?: Pick<NonNullable<EnclaveBridge["pairing"]>, "devices" | "revoke"> | undefined
}): React.JSX.Element | null {
  const text = strings.explore
  const base = useId()
  const [pode, setPode] = useState(false)
  const [links, setLinks] = useState<InviteLinkInfo[]>([])
  const [novo, setNovo] = useState<string | null>(null)
  const [copiado, setCopiado] = useState(false)
  const [estado, setEstado] = useState<ExploreState | null | undefined>(undefined)
  const [livres, setLivres] = useState<number | null>(null)
  const [confirmar, setConfirmar] = useState(false)
  /** The box under the points: "I understand, and this community has no sexual content." (1.4.13). */
  const [entendido, setEntendido] = useState(false)
  const [tirar, setTirar] = useState(false)
  const [descricao, setDescricao] = useState((description ?? "").slice(0, 300))
  const [erro, setErro] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  /** The devices of this account that keep the gate closed (Error 393), as the account names them. */
  const [antigos, setAntigos] = useState<AparelhoDaConta[]>([])
  const perguntar = useConfirmar()

  const mostrarErro = async (e: unknown): Promise<void> => {
    const mensagem = (e as Error)?.message ?? String(e)
    const causa = (e as Error)?.cause as { devices?: unknown } | undefined
    if (mensagem !== APARELHO_ANTIGO) return setErro(translateError(mensagem, causa))
    const chaves = Array.isArray(causa?.devices) ? causa.devices.map(String) : []
    const meus = ((await devices?.devices().catch(() => null)) ?? []).filter((a) => !a.esteAparelho && chaves.includes(a.deviceKey))
    setAntigos(meus)
    setErro(translateError(mensagem, { ...causa, device: meus.map(nomeDoAparelho).join(", ") }))
  }

  /** The same question and the same removal as Settings, Devices. Then the person tries again. */
  const revogar = (aparelho: AparelhoDaConta): void => {
    const remover = devices?.revoke
    if (!remover) return
    void perguntar({ titulo: strings.settings.revokeTitle, corpo: strings.settings.revokeBody, verbo: strings.settings.revoke, destructive: true }).then(async (sim) => {
      if (!sim) return
      setOcupado(true)
      try {
        await remover(aparelho.deviceKey)
        const restam = antigos.filter((a) => a.deviceKey !== aparelho.deviceKey)
        setAntigos(restam)
        setErro(restam.length === 0 ? null : translateError(APARELHO_ANTIGO, { device: restam.map(nomeDoAparelho).join(", ") }))
      } catch (e) {
        setErro(traduzirErro(e))
      } finally {
        setOcupado(false)
      }
    })
  }

  const carregar = useCallback(async () => {
    const sim = await explore.canManage(channel).catch(() => false)
    setPode(sim)
    if (!sim) return
    setLinks((await explore.links(channel).catch(() => [])).filter((l) => !l.revogada && l.expira > Date.now()))
    if (exploreOn) {
      setEstado(await explore.stateOf(channel).catch(() => null))
      setLivres(await explore.freeSlots().catch(() => null))
    }
  }, [channel, explore, exploreOn])
  useEffect(() => {
    void carregar()
  }, [carregar])

  const agir = async (fn: () => Promise<unknown>): Promise<void> => {
    setOcupado(true)
    setErro(null)
    setAntigos([])
    try {
      await fn()
      await carregar()
    } catch (e) {
      await mostrarErro(e)
    } finally {
      setOcupado(false)
    }
  }

  if (!pode) return null
  const data = (ms: number): string => new Date(ms).toLocaleDateString(localeDaLingua())
  const publico = estado !== null && estado !== undefined
  const usadas = livres === null ? null : 4 - livres
  const noLimite = livres === 0 && !publico

  /*
    The error, and "Revoke" for each old device of this account (Error 393). Inside the open
    sheet when there is one: the sheet covers the tab, and an error under it was not seen.
  */
  const avisos = (
    <>
      {erro && (
        <p role="alert" className="hint">
          {erro}
        </p>
      )}
      {devices?.revoke &&
        antigos.map((aparelho) => (
          <button key={aparelho.deviceKey} type="button" className="btn" disabled={ocupado} onClick={() => revogar(aparelho)}>
            {`${strings.settings.revoke} ${nomeDoAparelho(aparelho)}`}
          </button>
        ))}
    </>
  )

  return (
    <div className="seccao-convites">
      <h3>{text.linksTitle}</h3>
      <p className="hint">{text.linksLead}</p>
      <p className="hint" role="note">
        {text.membersVisible}
      </p>
      {links.length === 0 && novo === null && <p className="hint">{text.linksNone}</p>}
      <ul>
        {links.map((l) => (
          <li key={l.linkId}>
            <span>{text.linkExpires(data(l.expira))}</span>{" "}
            <button type="button" className="btn" disabled={ocupado} onClick={() => void agir(() => explore.linkRevoke(channel, l.linkId))}>
              {text.linkRemove}
            </button>
          </li>
        ))}
      </ul>
      {novo !== null && (
        <p>
          <input readOnly aria-label={text.linksTitle} value={novo} />{" "}
          <button
            type="button"
            className="btn"
            onClick={() => {
              void navigator.clipboard?.writeText(novo).then(() => setCopiado(true), () => {})
            }}
          >
            {copiado ? text.linkCopied : text.linkCopy}
          </button>
        </p>
      )}
      <button
        type="button"
        className="btn btn-primary"
        disabled={ocupado}
        onClick={() =>
          void agir(async () => {
            setCopiado(false)
            setNovo(await explore.linkCreate(channel))
          })
        }
      >
        {text.linkCreate}
      </button>

      {exploreOn && (
        <>
          <h3>{text.sectionTitle}</h3>
          <p>
            {estado === undefined
              ? null
              : estado === null
                ? text.statePrivate
                : estado.estado === "escondido"
                  ? text.stateHidden
                  : estado.estado === "contestado"
                    ? text.stateContested
                    : text.statePublic(data(estado.publicadoEm))}
          </p>
          <label>
            <input
              type="checkbox"
              role="switch"
              checked={publico}
              disabled={ocupado || noLimite}
              aria-describedby={`${base}-limite`}
              onChange={() => {
                if (publico) setTirar(true)
                else {
                  setEntendido(false)
                  setConfirmar(true)
                }
              }}
            />{" "}
            {text.toggle}
          </label>
          {usadas !== null && (
            <p id={`${base}-limite`} className="hint">
              {noLimite ? translateError("too many public communities") : text.slots(usadas)}
            </p>
          )}
          {confirmar && (
            <section role="dialog" aria-labelledby={`${base}-confirmar`} className="explorar-folha">
              <h4 id={`${base}-confirmar`}>{text.confirmTitle}</h4>
              <ul className="explorar-avisos">
                {text.confirmPoints.map(([primeira, resto]) => (
                  <li key={primeira}>
                    <strong>{primeira}</strong>
                    {resto ? ` ${resto}` : ""}
                  </li>
                ))}
              </ul>
              <label>
                {text.descriptionLabel}
                <textarea maxLength={300} value={descricao} onChange={(e) => setDescricao(e.target.value)} />
              </label>
              <label className="explorar-entendido">
                <input type="checkbox" checked={entendido} onChange={(e) => setEntendido(e.target.checked)} /> {text.confirmCheck}
              </label>
              {avisos}
              <button
                type="button"
                className="btn btn-primary"
                disabled={ocupado || !entendido}
                onClick={() =>
                  void agir(async () => {
                    await explore.publish(channel, { description: descricao })
                    setConfirmar(false)
                  })
                }
              >
                {text.makePublic}
              </button>
              <button type="button" className="btn" onClick={() => setConfirmar(false)}>
                {text.cancel}
              </button>
            </section>
          )}
          {tirar && (
            <section role="dialog" aria-label={text.remove} className="explorar-folha">
              <p>{text.removeConfirm}</p>
              {avisos}
              <button
                type="button"
                className="btn btn-primary"
                disabled={ocupado}
                onClick={() =>
                  void agir(async () => {
                    await explore.withdraw(channel)
                    setTirar(false)
                  })
                }
              >
                {text.remove}
              </button>
              <button type="button" className="btn" onClick={() => setTirar(false)}>
                {text.cancel}
              </button>
            </section>
          )}
        </>
      )}
      {!confirmar && !tirar && avisos}
    </div>
  )
}
