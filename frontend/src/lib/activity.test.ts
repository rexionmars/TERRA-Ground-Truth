import { describe, expect, it } from "vitest"

import { activityGrid, level, localISO, WEEKS } from "./activity"

describe("activityGrid", () => {
  const today = new Date(2026, 10, 26, 15, 0) // a Thursday

  it("draws 53 whole weeks ending on the week of today", () => {
    const g = activityGrid({}, today, "2000-01-01")
    expect(g.weeks).toHaveLength(WEEKS)
    for (const w of g.weeks) expect(w).toHaveLength(7)
    const last = g.weeks[WEEKS - 1]
    expect(last.map((c) => c.iso)).toContain("2026-11-26")
    // Friday and Saturday have not happened yet.
    expect(last.filter((c) => c.future).map((c) => c.iso)).toEqual([
      "2026-11-27",
      "2026-11-28",
    ])
  })

  it("counts only the days read and not after today", () => {
    const counts = {
      "2026-11-26": 3,
      "2026-11-27": 9,
      "2025-12-01": 4,
      "2025-11-30": 7,
    }
    const g = activityGrid(counts, today, "2025-12-01")
    expect(g.total).toBe(7)
    const before = g.weeks.flat().find((c) => c.iso === "2025-11-30")
    expect(before?.unread).toBe(true)
  })

  it("names each date once across a change to summer time", () => {
    const g = activityGrid({}, today, "2000-01-01")
    const days = g.weeks.flat().map((c) => c.iso)
    expect(new Set(days).size).toBe(days.length)
  })

  it("labels a month over the column its first Sunday falls in", () => {
    const g = activityGrid({}, today, "2000-01-01", (d) => `${d.getMonth() + 1}`)
    expect(g.months.length).toBeGreaterThanOrEqual(12)
    expect(new Set(g.months.map((m) => m.col)).size).toBe(g.months.length)
  })
})

describe("level", () => {
  it("keeps a day with no save below a day with one", () => {
    expect(level(0)).toBe(0)
    expect(level(1)).toBe(1)
  })

  it("rises in steps and stops at the loudest", () => {
    expect([10, 11, 30, 31, 60, 61, 500].map(level)).toEqual([1, 2, 2, 3, 3, 4, 4])
  })
})

describe("localISO", () => {
  it("writes the local calendar date", () => {
    expect(localISO(new Date(2026, 0, 5, 23, 59))).toBe("2026-01-05")
  })
})
