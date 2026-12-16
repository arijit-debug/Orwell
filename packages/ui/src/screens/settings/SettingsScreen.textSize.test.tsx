import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react"
import { BridgeContext } from "../../App.js"
import type { EnclaveBridge } from "../../bridge.js"
import { ToastProvider } from "../../components/Toast.js"
import { readPrefs } from "../../hooks/usePrefs.js"
import { strings } from "../../strings.js"
import { SettingsScreen } from "./SettingsScreen.js"

/** Settings, Account: the text size of this device (1.4.16, F12). */

beforeEach(() => localStorage.clear())
afterEach(() => {
  cleanup()
  delete document.documentElement.dataset.texto
})

const web = { temChaveDeConta: async () => false } as unknown as EnclaveBridge
const desktop = { ...web, overlay: { estado: () => {}, caras: () => {}, preferencias: () => {}, alternar: () => {}, repor: () => {} } } as unknown as EnclaveBridge

function renderSettings(bridge: EnclaveBridge): void {
  render(
    <BridgeContext.Provider value={bridge}>
      <ToastProvider>
        <SettingsScreen
          address="@me:casa.pt"
          connection="online"
          connectionDetail={null}
          onLock={() => {}}
          micMuted={false}
          soundOff={false}
          onToggleMic={() => {}}
          onToggleSound={() => {}}
          seccao="conta"
        />
      </ToastProvider>
    </BridgeContext.Provider>,
  )
}

describe("Settings: the text size", () => {
  it("four radios, Normal checked by default", () => {
    renderSettings(web)
    const grupo = screen.getByRole("radiogroup", { name: strings.settings.textSize })
    const radios = within(grupo).getAllByRole("radio")
    expect(radios.map((r) => r.textContent)).toEqual([...strings.settings.textSizes])
    expect(radios.map((r) => r.getAttribute("aria-checked"))).toEqual(["false", "true", "false", "false"])
    expect(screen.getByText(strings.settings.textSizeHint)).toBeTruthy()
    expect(screen.getByText(strings.settings.textSizeSample)).toBeTruthy()
  })

  it("choosing Large stores it and applies it", () => {
    renderSettings(web)
    const grupo = screen.getByRole("radiogroup", { name: strings.settings.textSize })
    fireEvent.click(within(grupo).getByRole("radio", { name: strings.settings.textSizes[2]! }))
    expect(readPrefs().tamanhoDoTexto).toBe(2)
    expect(document.documentElement.dataset.texto).toBe("2")
    expect(within(grupo).getByRole("radio", { name: strings.settings.textSizes[2]! }).getAttribute("aria-checked")).toBe("true")
    // The sample line shows the size it would have.
    expect(screen.getByText(strings.settings.textSizeSample).getAttribute("data-texto")).toBe("2")
  })

  it("the arrow keys move the choice, as in any radio group", () => {
    renderSettings(web)
    const grupo = screen.getByRole("radiogroup", { name: strings.settings.textSize })
    const normal = within(grupo).getByRole("radio", { name: strings.settings.textSizes[1]! })
    expect(normal.getAttribute("tabindex")).toBe("0")
    fireEvent.keyDown(normal, { key: "ArrowRight" })
    expect(readPrefs().tamanhoDoTexto).toBe(2)
    fireEvent.keyDown(within(grupo).getByRole("radio", { name: strings.settings.textSizes[2]! }), { key: "ArrowLeft" })
    expect(readPrefs().tamanhoDoTexto).toBe(1)
  })

  it("the zoom hint shows only in the desktop app", () => {
    renderSettings(web)
    expect(screen.queryByText(/zoom/i)).toBeNull()
    cleanup()
    renderSettings(desktop)
    expect(screen.getByText((texto) => texto === strings.settings.zoomHint("Ctrl") || texto === strings.settings.zoomHint("⌘"))).toBeTruthy()
  })
})
