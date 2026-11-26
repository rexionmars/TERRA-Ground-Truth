import { describe, expect, it } from "vitest"
import { DETAIL, rectFromDrag, reducedSize, toImage } from "./blurRegions"

describe("the mask's rectangles", () => {
  it("take a drag in any direction and stay inside the image", () => {
    expect(rectFromDrag(50, 40, 10, 10, 100, 100)).toEqual({
      x: 10,
      y: 10,
      w: 40,
      h: 30,
    })
    expect(rectFromDrag(-20, 90, 30, 140, 100, 100)).toEqual({
      x: 0,
      y: 90,
      w: 30,
      h: 10,
    })
    expect(rectFromDrag(10, 10, 12, 60, 100, 100)).toBeNull()
  })
  it("cover at least what was drawn once in the image's pixels", () => {
    expect(toImage({ x: 10.4, y: 5.5, w: 20.2, h: 10 }, 2, 1000, 1000)).toEqual({
      x: 20,
      y: 11,
      w: 42,
      h: 20,
    })
    expect(toImage({ x: 90, y: 90, w: 20, h: 20 }, 1, 100, 100)).toEqual({
      x: 90,
      y: 90,
      w: 10,
      h: 10,
    })
  })
  it("reduce a region to a few samples on its longest side", () => {
    expect(reducedSize(120, 60)).toEqual({ w: DETAIL, h: DETAIL / 2 })
    expect(reducedSize(400, 10)).toEqual({ w: DETAIL, h: 1 })
    expect(reducedSize(5, 3)).toEqual({ w: 5, h: 3 })
  })
})
