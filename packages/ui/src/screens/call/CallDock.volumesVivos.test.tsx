import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render } from "@testing-library/react"
import type { Participant } from "@enclave/client-core"
import type { EnclaveBridge, Profile } from "../../bridge.js"
import { chaveDoVolumeDaMusica } from "../../hooks/useMusicaDaChamada.js"
import { useVolumes } from "../../hooks/useVolumes.js"
import { ganhos, montarWebAudioFalso, vozFalsa } from "../../hooks/vozFalsa.js"
import { esquecerContextoDeAudio } from "../../lib/contextoDeAudio.js"
import { CallDock } from "./CallDock.js"
import { CallPanel } from "./CallPanel.js"

/**
 * GitHub issue #9 (1.4.12): "switching from voice to text temporarily resets a user's
 * custom volume level; it goes back to normal once you return to the voice channel".
 *
 * The call box in the sidebar (wide screen) is mounted for the whole call, silent while
 * the voice room is on screen. Each `useVolumes` held its own copy, read once at mount:
 * a volume chosen on the panel reached the disk and the panel, never the box that was
 * already mounted. Open a text room and the panel unmounts, the box takes the sound,
 * and plays everyone at its stale copy (100 %). Back in the voice room, the panel
 * mounts again, reads the disk, and the volume "comes back".
 *
 * The volumes now live in one store for the whole app (the call's), so every element
 * that plays the call obeys the latest choice, on every screen.
 */

afterEach(cleanup)
beforeEach(() => {
  localStorage.clear()
  esquecerContextoDeAudio()
})

vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined)

const perfil = { displayName: "Eu", donations: [] } as unknown as Profile

function painel(participants: Participant[]): React.JSX.Element {
  return (
    <CallPanel
      call={{ setMuted: () => {}, setCameraOff: () => {} } as unknown as EnclaveBridge["call"]}
      channel="!geral:s"
      participants={participants}
      localStream={null}
      selfLabel="Eu"
      selfProfile={perfil}
      nameFor={(sender) => sender}
      directory={new Map()}
      onToggleMic={() => {}}
      onToggleSound={() => {}}
      onLeave={() => {}}
    />
  )
}

function caixa(participants: Participant[], comAudio: boolean): React.JSX.Element {
  return (
    <CallDock
      variante="lateral"
      comAudio={comAudio}
      channel="!geral:s"
      channelLabel="geral"
      participants={participants}
      localStream={null}
      nameFor={(sender) => sender}
      onBack={() => {}}
      onLeave={() => {}}
    />
  )
}

/** The voice room on screen (panel plays, box silent), or a text room (box only, it plays). */
function ecra(participants: Participant[], salaDeVoz: boolean): React.JSX.Element {
  return (
    <>
      {salaDeVoz && <div className="sala">{painel(participants)}</div>}
      {caixa(participants, !salaDeVoz)}
    </>
  )
}

const cursor = (container: HTMLElement): HTMLInputElement => container.querySelector<HTMLInputElement>(".sala .chip-volume input[type='range']")!
const somDaCaixa = (container: HTMLElement): HTMLVideoElement[] => [...container.querySelectorAll<HTMLVideoElement>(".call-dock-audio video")]

describe("o volume de cada pessoa vive com a chamada, e não com a sala de voz no ecrã (issue #9)", () => {
  it("com a caixa já montada: escolher no painel, abrir uma sala de texto, e a pessoa continua no volume escolhido", () => {
    const quem = [{ address: "@ana:s", connected: true, stream: null } as Participant]
    const { container, rerender } = render(ecra(quem, true))
    fireEvent.change(cursor(container), { target: { value: "0.3" } })

    // A text room: the panel unmounts, the call stays alive and the box plays it.
    rerender(ecra(quem, false))
    expect(container.querySelector(".sala")).toBeNull()
    expect(somDaCaixa(container)[1]?.volume).toBeCloseTo(0.3)

    // And back: the same value, never a jump to 100 % on the way.
    rerender(ecra(quem, true))
    expect(cursor(container).value).toBe("0.3")
  })

  it("acima de 100 %: o ganho fica no valor escolhido quando o painel sai", () => {
    const audio = montarWebAudioFalso()
    try {
      const ana = vozFalsa("ana", 30)
      const quem = [{ address: "@ana:s", connected: true, stream: ana.stream } as Participant]
      const { container, rerender } = render(ecra(quem, true))
      fireEvent.change(cursor(container), { target: { value: "1.6" } })

      rerender(ecra(quem, false))

      expect(somDaCaixa(container)[1]?.muted).toBe(true)
      expect(ganhos.at(-1)?.gain.value).toBeCloseTo(1.6)
    } finally {
      audio.desmontar()
    }
  })

  it("o volume da música de alguém (o outro fluxo da pessoa) também", () => {
    const musica = vozFalsa("musica", 10)
    const quem = [{ address: "@ana:s", connected: true, stream: null, musica: musica.stream } as unknown as Participant]
    const { container, rerender } = render(ecra(quem, false))

    // Chosen elsewhere while the box plays (the member menu writes the same store).
    function Escolher(): null {
      const { definirVolume } = useVolumes()
      definirVolumeAqui = definirVolume
      return null
    }
    let definirVolumeAqui: ((endereco: string, valor: number) => void) | null = null
    render(<Escolher />)
    act(() => definirVolumeAqui!(chaveDoVolumeDaMusica("@ana:s"), 0.25))
    rerender(ecra(quem, false))

    const musicas = [...container.querySelectorAll<HTMLMediaElement>(".call-dock-audio audio, .call-dock-audio video")].filter((el) => el.srcObject === musica.stream)
    expect(musicas.length).toBeGreaterThan(0)
    expect(musicas[0]!.volume).toBeCloseTo(0.25)
  })
})
