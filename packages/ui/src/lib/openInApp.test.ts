import { expect, it, vi } from "vitest"
import { appInviteUrl, openRememberedInvite, rememberAppChoice } from "./openInApp.js"

const invite = "https://example.test/app/l/room#id.secret"
const appUrl = "orwell://example.test/app/l/room#id.secret"

it("only opens automatically after an explicit stored choice", () => {
  const storage = window.sessionStorage
  storage.clear()
  const navigate = vi.fn()
  expect(openRememberedInvite(appUrl, () => storage, navigate)).toBe(false)
  expect(navigate).not.toHaveBeenCalled()
  rememberAppChoice(() => storage)
  expect(openRememberedInvite(appUrl, () => storage, navigate)).toBe(true)
  expect(navigate).toHaveBeenCalledExactlyOnceWith(appUrl)
})

it("handles an unavailable storage getter", () => {
  const storage = () => { throw new Error("storage unavailable") }
  const navigate = vi.fn()
  expect(() => rememberAppChoice(storage)).not.toThrow()
  expect(openRememberedInvite(appUrl, storage, navigate)).toBe(false)
  expect(navigate).not.toHaveBeenCalled()
})

it("preserves the fragment and rejects insecure or oversized URLs", () => {
  expect(appInviteUrl(invite)).toBe(appUrl)
  expect(appInviteUrl(invite.replace("https:", "http:"))).toBeNull()
  expect(appInviteUrl(invite + "x".repeat(2048))).toBeNull()
})

it("falls back after two seconds when visible, or when the page returns", async () => {
  const { waitForBrowserFallback } = await import("./openInApp.js")
  vi.useFakeTimers()
  const visibility = vi.spyOn(document, "visibilityState", "get").mockReturnValue("hidden")
  const fallback = vi.fn()
  const stop = waitForBrowserFallback(document, fallback)
  try {
    vi.advanceTimersByTime(1999)
    expect(fallback).not.toHaveBeenCalled()
    vi.advanceTimersByTime(1)
    expect(fallback).not.toHaveBeenCalled()
    visibility.mockReturnValue("visible")
    document.dispatchEvent(new Event("visibilitychange"))
    expect(fallback).toHaveBeenCalledTimes(1)
  } finally {
    stop()
    visibility.mockRestore()
    vi.useRealTimers()
  }
})
