/*
  The geometry of the mask: the rectangles dragged over a frame, in the
  image's own pixels, and how far each is reduced before it is drawn back.

  A region is drawn down to `DETAIL` pixels on its longest side and back up
  with smoothing. What is left is a soft patch of a few colours: a face of
  100 px keeps 8 × 8 samples of itself, from which no feature can be read
  back, where a blur filter of a few pixels can be partly undone.
*/

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** The longest side, in pixels, a region is reduced to. */
export const DETAIL = 8

/** Regions smaller than this, in display pixels, are a slip of the pointer. */
const MIN_DRAG = 4

/**
 * The rectangle two pointer positions span, clipped to a width × height area,
 * or null when it is too small to be meant.
 */
export function rectFromDrag(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  width: number,
  height: number
): Rect | null {
  const clamp = (v: number, max: number) => Math.min(Math.max(v, 0), max)
  const x0 = clamp(Math.min(ax, bx), width)
  const y0 = clamp(Math.min(ay, by), height)
  const x1 = clamp(Math.max(ax, bx), width)
  const y1 = clamp(Math.max(ay, by), height)
  if (x1 - x0 < MIN_DRAG || y1 - y0 < MIN_DRAG) return null
  return { x: x0, y: y0, w: x1 - x0, h: y1 - y0 }
}

/**
 * A rectangle drawn on the screen in the image's pixels, `scale` being image
 * pixels per screen pixel. Rounded outward, so the region covers at least
 * what was drawn.
 */
export function toImage(r: Rect, scale: number, width: number, height: number): Rect {
  const x = Math.max(0, Math.floor(r.x * scale))
  const y = Math.max(0, Math.floor(r.y * scale))
  const x1 = Math.min(width, Math.ceil((r.x + r.w) * scale))
  const y1 = Math.min(height, Math.ceil((r.y + r.h) * scale))
  return { x, y, w: x1 - x, h: y1 - y }
}

/** The size a region is reduced to: its longest side DETAIL, at least 1 × 1. */
export function reducedSize(w: number, h: number): { w: number; h: number } {
  const f = DETAIL / Math.max(w, h, 1)
  if (f >= 1) return { w: Math.max(1, Math.round(w)), h: Math.max(1, Math.round(h)) }
  return { w: Math.max(1, Math.round(w * f)), h: Math.max(1, Math.round(h * f)) }
}
