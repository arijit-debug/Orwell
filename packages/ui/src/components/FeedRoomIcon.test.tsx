import { afterEach, describe, expect, it } from "vitest"
import { cleanup, render, screen } from "@testing-library/react"
import { renderToStaticMarkup } from "react-dom/server"
import type { ChannelRoom, Profile } from "../bridge.js"
import { ToastContext } from "./Toast.js"
import type { RoomGroup } from "../hooks/useRooms.js"
import { strings } from "../strings.js"
import { ChannelSidebar } from "../screens/chat/ChannelSidebar.js"
import { NewRoom } from "../screens/overlays/NewRoom.js"
import { FeedRoomIcon, PollRoomIcon, RoomGlyph, TextRoomIcon, TicketRoomIcon, VoiceRoomIcon } from "./SidebarIcons.js"

/**
 * A feed room (`layout: "feed"`, 1.4.12) has its own glyph wherever a room
 * shows one: the room list (desktop and phone share `ChannelSidebar`), the
 * room header (`RoomGlyph` in `ChatScreen`, see `App.cabecalho.test.tsx`) and
 * the New room type picker. A text room keeps the text glyph. The glyph is
 * decoration (`aria-hidden`): the accessible name stays the room name.
 */

afterEach(cleanup)

const noop = (): void => {}
const desenho = (elemento: React.JSX.Element): string => renderToStaticMarkup(elemento)
const FEED = desenho(<FeedRoomIcon size={14} />)
const TEXTO = desenho(<TextRoomIcon size={14} />)

describe("RoomGlyph for a feed room", () => {
  it("draws the feed glyph for layout feed, the text glyph for a plain text room", () => {
    expect(desenho(<RoomGlyph kind="text" layout="feed" size={14} />)).toBe(FEED)
    expect(desenho(<RoomGlyph kind="text" size={14} />)).toBe(TEXTO)
  })

  it("is a drawing of its own, unlike every other room glyph", () => {
    const outros = [TEXTO, desenho(<VoiceRoomIcon size={14} />), desenho(<TicketRoomIcon size={14} />), desenho(<PollRoomIcon size={14} />)]
    for (const outro of outros) expect(FEED).not.toBe(outro)
  })

  it("is in the family: 24 grid, 1.7 stroke, round ends, hidden from screen readers", () => {
    expect(FEED).toContain('viewBox="0 0 24 24"')
    expect(FEED).toContain('stroke-width="1.7"')
    expect(FEED).toContain('stroke-linecap="round"')
    expect(FEED).toContain('aria-hidden="true"')
  })
})

function sala(over: Partial<ChannelRoom> & { room: string; name: string }): ChannelRoom {
  return { category: "", kind: "text", position: 0, ...over }
}

describe("the room list shows the feed glyph", () => {
  const grupos: RoomGroup[] = [
    {
      category: "",
      rooms: [sala({ room: "", name: "geral", position: -1 }), sala({ room: "f1", name: "photos", layout: "feed", position: 1 })],
    },
  ]

  function lista(fechadas: ChannelRoom[] = []): React.JSX.Element {
    return (
      <ToastContext.Provider value={noop}>
        <ChannelSidebar
          view="chat"
          rooms={["!geral:s"]}
          labelFor={(channel) => channel}
          active="!geral:s"
          callChannel={null}
          ringing={new Map()}
          unreads={new Map()}
          profile={{ displayName: "Eu", donations: [] } as unknown as Profile}
          address="@abc:s"
          connection="online"
          open={false}
          onClose={noop}
          onSelectChannel={noop}
          onChannelMenu={noop}
          onCompose={noop}
          onEditProfile={noop}
          onPrompt={noop}
          onSaveStatus={noop}
          roomGroups={grupos}
          activeRoom=""
          onSelectRoom={noop}
          closedRooms={fechadas}
          onReopenRoom={noop}
        />
      </ToastContext.Provider>
    )
  }

  const glifoDe = (container: HTMLElement, nome: string): string => {
    const linha = [...container.querySelectorAll(".room-row")].find((r) => r.querySelector(".room-name")?.textContent === nome)
    return linha?.querySelector(".room-glyph")?.innerHTML ?? ""
  }

  it("an open feed room has the feed glyph and the text room keeps the text glyph", () => {
    const { container } = render(lista())
    expect(glifoDe(container, "photos")).toBe(FEED)
    expect(glifoDe(container, "geral")).toBe(TEXTO)
  })

  it("the accessible name of the row stays the room name", () => {
    render(lista())
    expect(screen.getByRole("button", { name: "photos" })).toBeTruthy()
  })
})

describe("the New room picker shows each type's glyph", () => {
  const glifoDoBotao = (nome: string): string =>
    screen.getByRole("button", { name: nome }).querySelector("svg")?.outerHTML ?? ""

  it("Feed shows the feed glyph and Text the text glyph, and the names stay the type", () => {
    render(<NewRoom onSubmit={async () => {}} onCancel={noop} />)
    expect(glifoDoBotao(strings.newRoom.kindFeed)).toBe(FEED)
    expect(glifoDoBotao(strings.newRoom.kindText)).toBe(TEXTO)
  })
})
