/*
  The view of an image in the workspace: the scale it is drawn at and where its
  top-left corner lies in the container. Screen coordinates are the container's
  own pixels; image coordinates are the picture's, so a brush of 40 image pixels
  covers the same ground at every zoom.

  Every function is pure: the canvas component keeps the state and asks these
  for the next view, which is what lets the arithmetic be tested without a
  document.
*/

export interface Size {
  width: number
  height: number
}

export interface Viewport {
  /** Screen pixels per image pixel. */
  scale: number
  /** The image's top-left corner, in container pixels. */
  x: number
  y: number
}

export interface Point {
  x: number
  y: number
}

/** Zoomed further out than this a 1920 px frame is 96 px wide. */
export const MIN_SCALE = 0.05

/** A 1920 px frame at 16× is 30 720 px, enough to place a road sign's edge. */
export const MAX_SCALE = 16

/** How much of the image stays in view while it is dragged, in screen pixels. */
const KEEP_VISIBLE = 40

function clamp(n: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, n))
}

export function clampScale(scale: number): number {
  return clamp(scale, MIN_SCALE, MAX_SCALE)
}

/** The image at `scale`, centred in the container. */
export function centredViewport(image: Size, view: Size, scale: number): Viewport {
  const s = clampScale(scale)
  return {
    scale: s,
    x: (view.width - image.width * s) / 2,
    y: (view.height - image.height * s) / 2,
  }
}

/** The largest scale at which the whole image fits, centred. */
export function fitViewport(image: Size, view: Size): Viewport {
  if (image.width <= 0 || image.height <= 0 || view.width <= 0 || view.height <= 0) {
    return { scale: 1, x: 0, y: 0 }
  }
  const scale = Math.min(view.width / image.width, view.height / image.height)
  return centredViewport(image, view, scale)
}

/** The image at 100 %, centred: one image pixel is one screen pixel. */
export function actualSizeViewport(image: Size, view: Size): Viewport {
  return centredViewport(image, view, 1)
}

/**
 * The view after zooming by `factor` around the container point (sx, sy). The
 * image point under that point stays under it, which is what a wheel over a
 * detail is asking for.
 */
export function zoomAt(
  viewport: Viewport,
  sx: number,
  sy: number,
  factor: number
): Viewport {
  const scale = clampScale(viewport.scale * factor)
  if (scale === viewport.scale) return viewport
  const k = scale / viewport.scale
  return {
    scale,
    x: sx - (sx - viewport.x) * k,
    y: sy - (sy - viewport.y) * k,
  }
}

/** The view moved by a drag in screen pixels. */
export function panBy(viewport: Viewport, dx: number, dy: number): Viewport {
  return { ...viewport, x: viewport.x + dx, y: viewport.y + dy }
}

/** The image point under a container point. */
export function screenToImage(viewport: Viewport, sx: number, sy: number): Point {
  return {
    x: (sx - viewport.x) / viewport.scale,
    y: (sy - viewport.y) / viewport.scale,
  }
}

/**
 * The view kept from being dragged out of sight: at least `KEEP_VISIBLE`
 * screen pixels of the image stay in the container on each axis. An image
 * smaller than that is centred instead, so it cannot be chased around.
 */
export function clampPan(viewport: Viewport, image: Size, view: Size): Viewport {
  const w = image.width * viewport.scale
  const h = image.height * viewport.scale
  const keepX = Math.min(KEEP_VISIBLE, view.width / 2)
  const keepY = Math.min(KEEP_VISIBLE, view.height / 2)

  const axis = (pos: number, size: number, viewSize: number, keep: number) => {
    if (size <= keep) return (viewSize - size) / 2
    return clamp(pos, keep - size, viewSize - keep)
  }

  return {
    scale: viewport.scale,
    x: axis(viewport.x, w, view.width, keepX),
    y: axis(viewport.y, h, view.height, keepY),
  }
}
