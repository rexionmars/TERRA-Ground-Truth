/**
 * The tab a message in the corner carries above its plate, in the construction
 * of the frame's corner pieces (lib/frameCorners.ts, TERRA's): a side at 60
 * degrees, the angle of TERRA's triangular mark, a convex corner 0.28 of the
 * rise where the side leaves the tab's top, and a concave fillet 0.32 of the
 * rise where it meets the plate. Kept apart from frameCorners.ts, which is
 * copied from TERRA value for value.
 */

/** How far the tab rises above the plate, in px: a 10 px mono label and its margin. */
export const TOAST_TAB_RISE = 20

const COS = 0.5
const SIN = Math.sqrt(3) / 2

const n = (v: number) => String(Math.round(v * 100) / 100)

/**
 * The tab's side, in a box of its own placed against the right of the label:
 * the path starts on the tab's top at x = 0, falls to the plate's edge at
 * y = `rise`, and closes back along that edge to x = 0. `width` is how far the
 * side runs from the label.
 */
export function tabSide(rise: number): { d: string; width: number } {
  const corner = 0.28 * rise
  const fillet = 0.32 * rise
  const run = rise / Math.tan(Math.PI / 3)
  const root = corner + run
  const width = root + fillet
  const d = [
    `M0 0 Q${n(corner)} 0 ${n(corner * (1 + COS))} ${n(corner * SIN)}`,
    `L${n(root - fillet * COS)} ${n(rise - fillet * SIN)}`,
    `Q${n(root)} ${n(rise)} ${n(width)} ${n(rise)} H0 Z`,
  ].join(" ")
  return { d, width: Number(n(width)) }
}
