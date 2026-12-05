import { describe, expect, it } from "vitest"

import {
  CARD_RADIUS,
  FRAME_EDGE,
  FRAME_REACH,
  LIGHTS_END,
  leftCorner,
  leftPieceExtent,
  rightCorner,
  rightPieceExtent,
  risingTab,
} from "./frameCorners"

describe("leftCorner", () => {
  it("holds the traffic lights beside the closed rail", () => {
    const d = leftCorner(52)
    expect(d).not.toBeNull()
    // The convex corner at the piece's foot, past the end of the lights.
    const foot = Number(d!.match(/Q([\d.]+) 32 /)?.[1])
    expect(foot).toBeGreaterThan(LIGHTS_END)
  })

  it("holds the traffic lights where there is no rail", () => {
    expect(leftCorner(FRAME_EDGE)).toContain(`M${FRAME_EDGE} 0 `)
  })

  it("is not drawn when the open rail holds the lights itself", () => {
    expect(leftCorner(208)).toBeNull()
  })

  it("turns the card's corner where its foot meets the card's side", () => {
    expect(leftCorner(52)).toContain(
      `A${CARD_RADIUS} ${CARD_RADIUS} 0 0 0 52 ${FRAME_REACH + CARD_RADIUS}`
    )
  })
})

describe("rightCorner", () => {
  it("rises at 60 degrees from its foot to the frame's edge", () => {
    const d = rightCorner(1200, 1432)
    // The side runs from the end of the top fillet to the start of the foot's
    // corner; its slope is the rise over the run between those two points.
    const side = d.match(/Q[\d.]+ \d+ ([\d.]+) ([\d.]+) L([\d.]+) ([\d.]+)/)
    expect(side).not.toBeNull()
    const [x1, y1, x2, y2] = side!.slice(1).map(Number)
    const angle = (Math.atan2(y2 - y1, Math.abs(x2 - x1)) * 180) / Math.PI
    expect(angle).toBeCloseTo(60, 0)
  })

  it("runs from the window's top edge down to the piece's depth", () => {
    const d = rightCorner(1200, 1432)
    expect(d.startsWith("M1432 0 ")).toBe(true)
    expect(d).toContain(`V${FRAME_EDGE}`)
    expect(d).toContain(
      `A${CARD_RADIUS} ${CARD_RADIUS} 0 0 1 1432 ${FRAME_REACH + CARD_RADIUS}`
    )
  })

  it("keeps its foot clear of what it holds", () => {
    const foot = Number(rightCorner(1200, 1432).match(/Q([\d.]+) 32 /)?.[1])
    expect(foot).toBeLessThan(1200)
  })
})

describe("the pieces' reach along the card's top edge", () => {
  // The piece's side, extended, crosses the frame's edge at the control point
  // of the fillet that joins them.
  const crossing = (d: string) =>
    Number(d.match(new RegExp(`Q([\\d.]+) ${FRAME_EDGE} `))?.[1])

  it("ends the left piece where its side meets the card's top edge", () => {
    expect(leftPieceExtent(52)).toBeCloseTo(crossing(leftCorner(52)!), 1)
  })

  it("puts the end of the left piece past the traffic lights", () => {
    expect(leftPieceExtent(52)).toBeGreaterThan(LIGHTS_END)
  })

  it("reaches nowhere where the open rail holds the lights and no piece is drawn", () => {
    expect(leftPieceExtent(208)).toBeNull()
  })

  it("starts the right piece where its side meets the card's top edge", () => {
    expect(rightPieceExtent(1200)).toBeCloseTo(crossing(rightCorner(1200, 1432)), 1)
  })
})

describe("risingTab", () => {
  it("rises from the picture's foot along its left edge", () => {
    const { d, height } = risingTab(420, 72)
    expect(height).toBe(72 + CARD_RADIUS)
    expect(d.startsWith(`M0 ${height} V0 `)).toBe(true)
    expect(d.endsWith(`${height} Z`)).toBe(true)
  })

  it("turns the picture's corner above it at the container radius", () => {
    expect(risingTab(420, 72).d).toContain(
      `A${CARD_RADIUS} ${CARD_RADIUS} 0 0 0 ${CARD_RADIUS} ${CARD_RADIUS}`
    )
  })

  it("is as wide at its top as what it holds", () => {
    const top = risingTab(420, 72).d.match(/ H([\d.]+) Q([\d.]+) /)
    expect(top).not.toBeNull()
    expect(Number(top![2])).toBe(420)
    expect(Number(top![1])).toBeCloseTo(420 - 0.28 * 72, 1)
  })

  it("falls at 60 degrees to the foot", () => {
    const { d } = risingTab(420, 72)
    const side = d.match(/Q[\d.]+ \d+ ([\d.]+) ([\d.]+) L([\d.]+) ([\d.]+)/)
    expect(side).not.toBeNull()
    const [x1, y1, x2, y2] = side!.slice(1).map(Number)
    expect((Math.atan2(y2 - y1, x2 - x1) * 180) / Math.PI).toBeCloseTo(60, 0)
  })
})
