import { createContext } from "react"
import type { AvisoDaContaNova } from "../lib/avisoDaContaNova.js"

/**
 * Why this account cannot vote now, or `null` when it can (17/11/2026).
 *
 * Since 1.4.16 (F21) an account younger than 5 days sees the poll exactly as an
 * older one: the options look normal, and the notice, with the time left, comes
 * only when it taps one, and the vote does not leave. So this is a function, read
 * at the tap. A context, not a prop, because the same card draws in the
 * conversation, in the polls room and on the wall, and the reason is the same in
 * all of them: it is about the account, not the poll.
 */
export const SemVotoContext = createContext<(() => AvisoDaContaNova) | null>(null)
