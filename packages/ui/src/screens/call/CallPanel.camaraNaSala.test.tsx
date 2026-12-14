import { afterEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import type { Participant } from "@enclave/client-core"
import type { UserAddress } from "@enclave/protocol"
import { BridgeContext } from "../../App.js"
import type { EnclaveBridge, Profile } from "../../bridge.js"
import { strings } from "../../strings.js"
import { CallPanel } from "./CallPanel.js"

/**
 * The camera in a group voice room (1.4.13). The bar had microphone, sound, screen
 * and leave only; the camera existed only in a call started with video. Now a voice room
 * call has "Turn on camera" next to the screen, and camera tiles stay small: no full
 * screen, no stage, no "View" for a camera (the screen keeps its own views).
 */

afterEach(cleanup)

vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(undefined)

const perfil: Profile = { displayName: "Eu", donations: [], updatedAt: 1 }

function comCamara(id: string): MediaStream {
  const audio = { kind: "audio", enabled: true, stop: () => {} }
  const video = { kind: "video", enabled: true, stop: () => {} }
  return { id, getTracks: () => [audio, video], getVideoTracks: () => [video], getAudioTracks: () => [audio] } as unknown as MediaStream
}

function ana(extra: Partial<Participant> = {}): Participant {
  return {
    address: "@ana:s" as UserAddress,
    connected: true,
    stream: null,
    screen: null,
    video: false,
    encrypted: true,
    micMuted: false,
    ecraOferecido: false,
    aVerONossoEcra: false,
    ...extra,
  }
}

function montar(props: { onLigarCamara?: () => void; participants?: Participant[]; localStream?: MediaStream | null }) {
  const bridge = { media: { bytes: vi.fn(), fixar: vi.fn(), soltar: vi.fn() }, on: {} } as unknown as EnclaveBridge
  return render(
    <BridgeContext.Provider value={bridge}>
      <CallPanel
        call={{ setMuted: () => {}, setCameraOff: () => {}, podePartilharEcra: true, tectoDePartilha: 20 } as unknown as EnclaveBridge["call"]}
        channel="!geral:s"
        participants={props.participants ?? [ana()]}
        localStream={props.localStream ?? null}
        selfLabel="Eu"
        selfProfile={perfil}
        nameFor={(sender) => sender}
        directory={new Map()}
        onToggleMic={() => {}}
        onToggleSound={() => {}}
        onLeave={() => {}}
        {...(props.onLigarCamara ? { onLigarCamara: props.onLigarCamara } : {})}
      />
    </BridgeContext.Provider>,
  )
}

describe("the camera in a group voice room (1.4.13)", () => {
  it('a voice room call without a camera has "Turn on camera", and it asks the shell', () => {
    const onLigarCamara = vi.fn()
    montar({ onLigarCamara })
    fireEvent.click(screen.getByRole("button", { name: strings.call.cameraOn }))
    expect(onLigarCamara).toHaveBeenCalledTimes(1)
  })

  it("without the shell's offer (a server with no video path), no camera button", () => {
    montar({})
    expect(screen.queryByRole("button", { name: strings.call.cameraOn })).toBeNull()
  })

  it("a camera tile is small: no full screen and no View, and a tap on it opens nothing", () => {
    const { container } = montar({ participants: [ana({ video: true, stream: comCamara("ana") })] })
    const tile = [...container.querySelectorAll(".call-people .call-person")].find((el) => el.querySelector(".call-chip-camara")) as HTMLElement
    expect(tile).toBeTruthy()
    expect(within(tile).queryByRole("button", { name: /ecrã inteiro|full screen|ver|view|ampliar/i })).toBeNull()
    fireEvent.click(tile)
    expect(container.querySelector(".call-corpo.com-foco")).toBeNull()
    expect(document.fullscreenElement ?? null).toBeNull()
  })
})
