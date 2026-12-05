import { createContext, useContext, useEffect, type ReactNode } from "react"
import type { ProjectState } from "@/lib/types"

/**
 * Where the reader is: one of the places on the rail (Rail). As in TERRA, the
 * rail holds where a reader can go, and what can be done where they are is on
 * that place (the project's actions are in its menu in the path).
 */
export type Place = "projects" | "project" | "settings"

/** The pages of Settings, down its left column. */
export type SettingsPage = "profile"

export interface NavigationValue {
  place: Place
  settingsPage: SettingsPage
  /** The open project, which the rail offers as a place; null when none is. */
  project: ProjectState | null
  /** The start screen: the account's projects, and a new one. */
  goProjects: () => void
  /** Back to the open project. */
  goProject: () => void
  /** Settings, on the page given or on the one it was left on. */
  goSettings: (page?: SettingsPage) => void
  /**
   * What the open project's page does before another project takes its
   * place: the page of points saves the answer being edited. It resolves to
   * false when that could not be done, and the other project is not opened.
   */
  beforeLeave: { current: (() => Promise<boolean>) | null }
}

const NavigationContext = createContext<NavigationValue | null>(null)

/** Holds where the reader is for the rail and the pages; App keeps the state. */
export function NavigationProvider({
  value,
  children,
}: {
  value: NavigationValue
  children: ReactNode
}) {
  return (
    <NavigationContext.Provider value={value}>{children}</NavigationContext.Provider>
  )
}

export function useNavigation(): NavigationValue {
  const v = useContext(NavigationContext)
  if (!v) throw new Error("useNavigation is called outside NavigationProvider")
  return v
}

/**
 * Registers what the page does before another project takes its place
 * (NavigationValue.beforeLeave), for as long as the page is mounted.
 */
export function useBeforeLeave(leave: () => Promise<boolean>) {
  const { beforeLeave } = useNavigation()
  useEffect(() => {
    beforeLeave.current = leave
    return () => {
      if (beforeLeave.current === leave) beforeLeave.current = null
    }
  })
}

/** Runs what the open project's page does before it is left; true when there is nothing. */
export async function leaveProject(nav: NavigationValue): Promise<boolean> {
  const leave = nav.beforeLeave.current
  return leave ? leave() : true
}
