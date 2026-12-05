import { describe, expect, it } from "vitest"

import { tabSide } from "./toastTab"

const points = (d: string) =>
  [...d.matchAll(/(-?[\d.]+) (-?[\d.]+)/g)].map((m) => [Number(m[1]), Number(m[2])])

describe("tabSide", () => {
  it("starts on the tab's top against the label and closes along the plate's edge", () => {
    const { d, width } = tabSide(20)
    expect(d.startsWith("M0 0 ")).toBe(true)
    expect(d.endsWith(` ${width} 20 H0 Z`)).toBe(true)
  })

  it("falls at 60 degrees between its corner and its fillet", () => {
    const p = points(tabSide(20).d)
    // The end of the top corner, then the start of the foot's fillet.
    const [x0, y0] = p[2]
    const [x1, y1] = p[3]
    const angle = (Math.atan2(y1 - y0, x1 - x0) * 180) / Math.PI
    expect(angle).toBeCloseTo(60, 0)
  })

  it("runs as far as its corner, its slope and its fillet together", () => {
    const rise = 20
    const expected = 0.28 * rise + rise / Math.tan(Math.PI / 3) + 0.32 * rise
    expect(tabSide(rise).width).toBeCloseTo(expected, 2)
  })
})
