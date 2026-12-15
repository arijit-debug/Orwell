import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen } from "@testing-library/react"
import { BridgeContext } from "../../App.js"
import type { EnclaveBridge } from "../../bridge.js"
import { ToastProvider } from "../../components/Toast.js"
import { PREFS_KEY } from "../../hooks/usePrefs.js"
import { SEASONAL_TOUCHES_KEY, seasonalTouchesOn } from "../../lib/seasonal.js"
import { strings } from "../../strings.js"
import { SettingsScreen } from "./SettingsScreen.js"

/**
 * The "Seasonal touches" switch (1.4.14): on by default, this device only, and
 * shown only inside the season window.
 */

const bridge = { temChaveDeConta: async () => false } as unknown as EnclaveBridge

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers({ toFake: ["Date"] })
  vi.setSystemTime(new Date(2026, 11, 20, 18, 0))
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

function renderSettings(): void {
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

const toggle = (): HTMLElement | null => screen.queryByRole("switch", { name: strings.settings.seasonalTouches })

describe("the Seasonal touches switch", () => {
  it("shows in the season, on by default, with its note", () => {
    renderSettings()
    expect(toggle()?.getAttribute("aria-checked")).toBe("true")
    expect(screen.getByText(strings.settings.seasonalTouchesNote)).toBeTruthy()
  })

  it("turning it off is stored on this device only, outside the synced preferences", () => {
    renderSettings()
    fireEvent.click(toggle() as HTMLElement)
    expect(toggle()?.getAttribute("aria-checked")).toBe("false")
    expect(seasonalTouchesOn()).toBe(false)
    expect(localStorage.getItem(SEASONAL_TOUCHES_KEY)).toBe("off")
    expect(localStorage.getItem(PREFS_KEY) ?? "").not.toContain("seasonal")
    fireEvent.click(toggle() as HTMLElement)
    expect(seasonalTouchesOn()).toBe(true)
  })

  it("is hidden outside the season", () => {
    vi.setSystemTime(new Date(2027, 0, 7, 0, 0))
    renderSettings()
    expect(toggle()).toBeNull()
    expect(screen.queryByText(strings.settings.seasonalTouchesNote)).toBeNull()
  })
})
