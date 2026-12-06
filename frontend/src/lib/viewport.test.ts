import { describe, expect, it } from "vitest"
import {
  actualSizeViewport,
  clampPan,
  fitViewport,
  panBy,
  screenToImage,
  zoomAt,
  type Viewport,
} from "./viewport"

const image = { width: 1000, height: 500 }
const view = { width: 800, height: 600 }

describe("the view of the frame in the workspace", () => {
  it("fits the whole image in the container and centres it", () => {
    const v = fitViewport(image, view)
    expect(v.scale).toBeCloseTo(0.8)
    expect(v.x).toBeCloseTo(0)
    expect(v.y).toBeCloseTo(100)
  })

  it("centres a frame at 100 % without scaling it", () => {
    const v = actualSizeViewport(image, view)
    expect(v).toEqual({ scale: 1, x: -100, y: 50 })
  })

  it("keeps the image point under the cursor while zooming", () => {
    const start: Viewport = { scale: 1, x: -100, y: 50 }
    const before = screenToImage(start, 300, 200)
    const zoomed = zoomAt(start, 300, 200, 2)
    expect(zoomed.scale).toBe(2)
    expect(screenToImage(zoomed, 300, 200)).toEqual(before)
  })

  it("stops zooming at the limits", () => {
    expect(zoomAt({ scale: 15, x: 0, y: 0 }, 10, 10, 4).scale).toBe(16)
    expect(zoomAt({ scale: 0.06, x: 0, y: 0 }, 10, 10, 0.1).scale).toBe(0.05)
  })

  it("moves the image by the drag, in screen pixels", () => {
    expect(panBy({ scale: 2, x: 10, y: 20 }, 5, -7)).toEqual({
      scale: 2,
      x: 15,
      y: 13,
    })
  })

  it("keeps part of the image in view instead of letting it be dragged away", () => {
    const far = clampPan({ scale: 1, x: 5000, y: -5000 }, image, view)
    expect(far.x).toBe(800 - 40)
    expect(far.y).toBe(40 - 500)
  })

  it("centres an image smaller than the margin it keeps", () => {
    const tiny = { width: 10, height: 10 }
    expect(clampPan({ scale: 1, x: 700, y: 500 }, tiny, view)).toEqual({
      scale: 1,
      x: 395,
      y: 295,
    })
  })
})
