const choiceKey = "orwell.open-in-app"
const maxLinkLength = 2048

export function appInviteUrl(link: string): string | null {
  if (link.length > maxLinkLength || !link.startsWith("https://")) return null
  return "orwell:" + link.slice("https:".length)
}

type StorageAccess = () => Storage

export function rememberAppChoice(storage: StorageAccess): void {
  try {
    storage().setItem(choiceKey, "1")
  } catch {
    // The current choice still works with storage disabled.
  }
}

export function openRememberedInvite(url: string, storage: StorageAccess, navigate: (url: string) => void): boolean {
  try {
    if (storage().getItem(choiceKey) !== "1") return false
  } catch {
    return false
  }
  navigate(url)
  return true
}

export function waitForBrowserFallback(document: Document, fallback: () => void): () => void {
  const checkVisibility = () => {
    if (document.visibilityState !== "visible") return
    document.removeEventListener("visibilitychange", checkVisibility)
    fallback()
  }
  const timer = setTimeout(() => {
    document.addEventListener("visibilitychange", checkVisibility)
    checkVisibility()
  }, 2000)
  return () => {
    clearTimeout(timer)
    document.removeEventListener("visibilitychange", checkVisibility)
  }
}
