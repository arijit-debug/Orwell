import { afterEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render } from "@testing-library/react"
import { useZonaDeLargar } from "./useZonaDeLargar.js"

afterEach(cleanup)

/** The drop zone over a conversation (P4.2, 1.4.16). */

function Area({ onLargar, ativa = true }: { onLargar: (dados: DataTransfer) => void; ativa?: boolean }): React.JSX.Element {
  const { visivel, propriedades } = useZonaDeLargar({ ativa, onLargar })
  return (
    <div>
      <div data-testid="area" {...propriedades}>
        <p data-testid="filho">a message</p>
      </div>
      <div data-testid="fora">outside</div>
      {visivel && <div data-testid="zona">drop here</div>}
    </div>
  )
}

const comFicheiros = { dataTransfer: { types: ["Files"], files: [], items: [] } }
const comTexto = { dataTransfer: { types: ["text/plain"], files: [], items: [] } }

describe("useZonaDeLargar", () => {
  it("shows only for a drag that carries files", () => {
    const { getByTestId, queryByTestId } = render(<Area onLargar={vi.fn()} />)
    fireEvent.dragEnter(getByTestId("area"), comTexto)
    expect(queryByTestId("zona")).toBeNull()
    fireEvent.dragEnter(getByTestId("area"), comFicheiros)
    expect(queryByTestId("zona")).not.toBeNull()
  })

  it("enter and leave across children do not flicker", () => {
    const { getByTestId, queryByTestId } = render(<Area onLargar={vi.fn()} />)
    fireEvent.dragEnter(getByTestId("area"), comFicheiros)
    // Into a child: the browser sends enter on the child, then leave on the parent.
    fireEvent.dragEnter(getByTestId("filho"), comFicheiros)
    fireEvent.dragLeave(getByTestId("area"), comFicheiros)
    expect(queryByTestId("zona")).not.toBeNull()
    fireEvent.dragLeave(getByTestId("filho"), comFicheiros)
    expect(queryByTestId("zona")).toBeNull()
  })

  it("Escape closes it", () => {
    const { getByTestId, queryByTestId } = render(<Area onLargar={vi.fn()} />)
    fireEvent.dragEnter(getByTestId("area"), comFicheiros)
    act(() => {
      fireEvent.keyDown(document, { key: "Escape" })
    })
    expect(queryByTestId("zona")).toBeNull()
  })

  it("a drop in the zone hands the files over and closes it", () => {
    const largar = vi.fn()
    const { getByTestId, queryByTestId } = render(<Area onLargar={largar} />)
    fireEvent.dragEnter(getByTestId("area"), comFicheiros)
    expect(fireEvent.dragOver(getByTestId("area"), comFicheiros)).toBe(false)
    expect(fireEvent.drop(getByTestId("area"), comFicheiros)).toBe(false)
    expect(largar).toHaveBeenCalledTimes(1)
    expect(queryByTestId("zona")).toBeNull()
  })

  it("a drop outside the zone is prevented and attaches nothing", () => {
    const largar = vi.fn()
    const { getByTestId } = render(<Area onLargar={largar} />)
    expect(fireEvent.dragOver(getByTestId("fora"), comFicheiros)).toBe(false)
    expect(fireEvent.drop(getByTestId("fora"), comFicheiros)).toBe(false)
    // Text dragged outside keeps the browser's own behaviour.
    expect(fireEvent.drop(getByTestId("fora"), comTexto)).toBe(true)
    expect(largar).not.toHaveBeenCalled()
  })

  it("an inactive zone never shows and a drop on it attaches nothing", () => {
    const largar = vi.fn()
    const { getByTestId, queryByTestId } = render(<Area onLargar={largar} ativa={false} />)
    fireEvent.dragEnter(getByTestId("area"), comFicheiros)
    expect(queryByTestId("zona")).toBeNull()
    expect(fireEvent.drop(getByTestId("area"), comFicheiros)).toBe(false)
    expect(largar).not.toHaveBeenCalled()
  })

  it("a dialog open keeps it hidden", () => {
    const largar = vi.fn()
    const { getByTestId, queryByTestId } = render(
      <>
        <Area onLargar={largar} />
        <div role="dialog" aria-modal="true" />
      </>,
    )
    fireEvent.dragEnter(getByTestId("area"), comFicheiros)
    expect(queryByTestId("zona")).toBeNull()
    fireEvent.drop(getByTestId("area"), comFicheiros)
    expect(largar).not.toHaveBeenCalled()
  })
})
