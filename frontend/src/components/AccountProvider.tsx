import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react"
import { api, errorText } from "@/lib/api"
import type { AccountUser } from "@/lib/types"

/** Which of the account's dialogs is open. */
export type AccountView = "sign-in" | "register" | "profile" | null

export interface AccountContextValue {
  /** The TERRA account signed in on this machine, or null when nobody is. */
  user: AccountUser | null
  /** Why the account folder could not be read, when it could not. */
  problem: string
  view: AccountView
  show: (view: AccountView) => void
  /** Takes an account a call has just returned, or null after signing out. */
  setUser: (user: AccountUser | null) => void
  /** Reads who is signed in again. */
  refresh: () => Promise<void>
}

const AccountContext = createContext<AccountContextValue | null>(null)

/**
 * Who is signed in, for every page. The account is shared with TERRA Earth
 * Observation, so it is read again whenever the window comes back to the
 * front: a sign-in or a sign-out made there is then shown here.
 */
export function AccountProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<AccountUser | null>(null)
  const [problem, setProblem] = useState("")
  const [view, show] = useState<AccountView>(null)

  const refresh = useCallback(async () => {
    try {
      const s = await api.account()
      setUser(s.user)
      setProblem(s.problem)
    } catch (e) {
      setProblem(errorText(e))
    }
  }, [])

  useEffect(() => {
    void refresh()
    const onFront = () => {
      if (document.visibilityState === "visible") void refresh()
    }
    window.addEventListener("focus", onFront)
    document.addEventListener("visibilitychange", onFront)
    return () => {
      window.removeEventListener("focus", onFront)
      document.removeEventListener("visibilitychange", onFront)
    }
  }, [refresh])

  const value = useMemo(
    () => ({ user, problem, view, show, setUser, refresh }),
    [user, problem, view, refresh]
  )
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>
}

export function useAccount(): AccountContextValue {
  const v = useContext(AccountContext)
  if (!v) throw new Error("useAccount is called outside AccountProvider")
  return v
}
