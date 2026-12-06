/*
  A history of values: what is now, what came before and what an undo would
  bring back. The workspace keeps the instances in it, so every mark, stroke,
  class change and removal can be stepped back and forward.
*/

export interface History<T> {
  past: T[]
  present: T
  future: T[]
}

export function beginHistory<T>(present: T): History<T> {
  return { past: [], present, future: [] }
}

/** A new present; anything that was undone is no longer reachable. */
export function recordHistory<T>(history: History<T>, present: T): History<T> {
  return { past: [...history.past, history.present], present, future: [] }
}

export function undoHistory<T>(history: History<T>): History<T> {
  if (history.past.length === 0) return history
  const present = history.past[history.past.length - 1]
  return {
    past: history.past.slice(0, -1),
    present,
    future: [history.present, ...history.future],
  }
}

export function redoHistory<T>(history: History<T>): History<T> {
  if (history.future.length === 0) return history
  const [present, ...future] = history.future
  return {
    past: [...history.past, history.present],
    present,
    future,
  }
}

export function canUndoHistory<T>(history: History<T>): boolean {
  return history.past.length > 0
}

export function canRedoHistory<T>(history: History<T>): boolean {
  return history.future.length > 0
}
