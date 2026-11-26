/*
  The interface's theme. Go keeps the choice (app_preferences.go), so it
  survives a new build; the browser's storage holds a copy only so the first
  frame is drawn in the right theme before Go answers.
*/
export type Theme = "terra" | "frosted"

export const THEMES: { id: Theme; label: string }[] = [
  { id: "terra", label: "TERRA" },
  { id: "frosted", label: "Frosted" },
]

const KEY = "theme"

export function isTheme(v: unknown): v is Theme {
  return v === "terra" || v === "frosted"
}

/** Draws the page in a theme and remembers it for the next first frame. */
export function applyTheme(t: Theme): void {
  if (t === "terra") delete document.documentElement.dataset.theme
  else document.documentElement.dataset.theme = t
  try {
    localStorage.setItem(KEY, t)
  } catch {
    // Storage may be refused; Go still holds the choice.
  }
}

/** The theme the page drew last, read before Go answers. */
export function cachedTheme(): Theme {
  try {
    const v = localStorage.getItem(KEY)
    return isTheme(v) ? v : "terra"
  } catch {
    return "terra"
  }
}
