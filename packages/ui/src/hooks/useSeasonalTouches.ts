import { useCallback, useEffect, useState } from "react"
import { SEASONAL_TOUCHES_EVENT, SEASONAL_TOUCHES_KEY, seasonalTouchesOn, setSeasonalTouches } from "../lib/seasonal.js"

/**
 * The "Seasonal touches" switch for a component: its value, kept in step with
 * this tab (`SEASONAL_TOUCHES_EVENT`) and the others (`storage`), and a setter.
 * This device only; see `SEASONAL_TOUCHES_KEY`.
 */
export function useSeasonalTouches(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => seasonalTouchesOn())
  useEffect(() => {
    const read = (): void => setOn(seasonalTouchesOn())
    const fromOtherTab = (event: StorageEvent): void => {
      if (event.key === null || event.key === SEASONAL_TOUCHES_KEY) read()
    }
    window.addEventListener(SEASONAL_TOUCHES_EVENT, read)
    window.addEventListener("storage", fromOtherTab)
    return () => {
      window.removeEventListener(SEASONAL_TOUCHES_EVENT, read)
      window.removeEventListener("storage", fromOtherTab)
    }
  }, [])
  const change = useCallback((next: boolean) => setSeasonalTouches(next), [])
  return [on, change]
}
