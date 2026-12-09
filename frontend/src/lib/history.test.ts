import { describe, expect, it } from "vitest"
import {
  beginHistory,
  canRedoHistory,
  canUndoHistory,
  recordHistory,
  redoHistory,
  undoHistory,
} from "@/lib/history"

describe("a history of values", () => {
  it("steps back and forward through what was recorded", () => {
    let h = beginHistory("blank")
    h = recordHistory(h, "polygon")
    h = recordHistory(h, "polygon and box")
    expect(h.present).toBe("polygon and box")
    h = undoHistory(h)
    expect(h.present).toBe("polygon")
    h = undoHistory(h)
    expect(h.present).toBe("blank")
    expect(canUndoHistory(h)).toBe(false)
    h = redoHistory(h)
    expect(h.present).toBe("polygon")
    h = redoHistory(h)
    expect(h.present).toBe("polygon and box")
    expect(canRedoHistory(h)).toBe(false)
  })

  it("drops what was undone when a new value is recorded", () => {
    let h = beginHistory(0)
    h = recordHistory(h, 1)
    h = recordHistory(h, 2)
    h = undoHistory(h)
    expect(canRedoHistory(h)).toBe(true)
    h = recordHistory(h, 3)
    expect(h.present).toBe(3)
    expect(canRedoHistory(h)).toBe(false)
    expect(redoHistory(h)).toBe(h)
  })

  it("stops at either end instead of losing the value it holds", () => {
    const start = beginHistory("only")
    expect(undoHistory(start)).toBe(start)
    expect(redoHistory(start)).toBe(start)
  })
})
