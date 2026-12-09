/*
  The icons, as TERRA draws them (frontend/src/components/icons.tsx and
  lineIcons.tsx in TERRA's repository), so a control here and its twin there
  look the same.

  Two kinds, as there. The filled glyphs are KDE's Breeze icons,
  LGPL-3.0-or-later, copied from TERRA's generated set; each names the Breeze
  file it came from. The line icons are TERRA's own drawings in Breeze's
  grammar: a 16-unit grid, one-unit strokes on half units (whole pixels at 1x),
  currentColor, round caps and joins. PlaceNames, Sample, Export and Files are
  drawn here in that grammar, since TERRA has no icon for those words.

  1em and currentColor, so a glyph follows the text it sits in until a class
  sizes it with size-* or colours it with text-*.

  THE MARKUP OBJECT IS MADE ONCE PER ICON. React 19 compares it by identity, and
  a new one on each render rewrites the svg's children. A render between a
  press and its release (pressing a map button also makes its half the active
  one) then removed the path the press began on, and the button never received
  the click.
*/
import type { ComponentType, SVGProps } from "react"

export type Icon = ComponentType<SVGProps<SVGSVGElement>>

function breeze(body: string): Icon {
  const html = { __html: body }
  return function BreezeIcon(props) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 16 16"
        width="1em"
        height="1em"
        fill="currentColor"
        aria-hidden="true"
        {...props}
        dangerouslySetInnerHTML={html}
      />
    )
  }
}

function line(body: string): Icon {
  const html = { __html: body }
  return function LineIcon(props) {
    return (
      <svg
        xmlns="http://www.w3.org/2000/svg"
        viewBox="0 0 16 16"
        width="1em"
        height="1em"
        fill="none"
        aria-hidden="true"
        {...props}
        dangerouslySetInnerHTML={html}
      />
    )
  }
}

const STROKE =
  'fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"'

/** actions/16/go-previous */
export const CaretLeft = breeze(
  '<path d="M4.293 8l6 6 .707-.707L5.707 8 11 2.707 10.293 2l-6 6z"/>'
)

/** actions/16/go-next */
export const CaretRight = breeze(
  '<path d="M11.707 8l-6 6L5 13.293 10.293 8 5 2.707 5.707 2l6 6z"/>'
)

/** actions/16/go-down */
export const CaretDown = breeze(
  '<path d="M8 11.707l-6-6L2.707 5 8 10.293 13.293 5l.707.707-6 6z"/>'
)

/** actions/16/go-down, turned over. */
export const CaretUp = breeze(
  '<path transform="rotate(180 8 8)" d="M8 11.707l-6-6L2.707 5 8 10.293 13.293 5l.707.707-6 6z"/>'
)

/** actions/16/checkmark */
export const Check = breeze(
  '<path d="M 13.273438 3.5 L 5.6367188 11.060547 L 2.7265625 8.1796875 L 2 8.9003906 L 4.9082031 11.779297 L 5.6367188 12.5 L 6.7265625 11.419922 L 14 4.2207031 L 13.273438 3.5 z"/>'
)

/** actions/16/edit-copy */
export const Copy = breeze(
  '<path d="M 3 2 L 3 12 L 6 12 L 6 14 L 14 14 L 14 7 L 11 4 L 10 4 L 8 2 L 3 2 Z M 4 3 L 7 3 L 7 4 L 6 4 L 6 11 L 4 11 L 4 3 Z M 7 5 L 10 5 L 10 8 L 13 8 L 13 13 L 7 13 L 7 5 Z"/>'
)

/** actions/16/help-about */
export const Info = breeze(
  '<g fill-rule="evenodd"><path d="m8 2a6 6 0 0 0 -6 6 6 6 0 0 0 6 6 6 6 0 0 0 6-6 6 6 0 0 0 -6-6zm0 1a5 5 0 0 1 5 5 5 5 0 0 1 -5 5 5 5 0 0 1 -5-5 5 5 0 0 1 5-5z"/><path d="m7 4h2v2h-2z"/><path d="m7 7h2v5h-2z"/></g>'
)

/** actions/16/value-decrease */
export const Minus = breeze('<path d="M 3,7 3,9 13,9 13,7 3,7 Z"/>')

/** actions/16/list-add */
export const Plus = breeze(
  '<path d="M 7 3.0058594 L 7 8 L 2 8 L 2 8.9980469 L 7 8.9980469 L 7 14.007812 L 8 14.007812 L 8 8.9980469 L 13 8.9980469 L 13 8 L 8 8 L 8 3.0058594 L 7 3.0058594 z"/>'
)

/** status/16/dialog-warning */
export const Warning = breeze(
  '<mask id="breeze-cut-Warning"><path fill="#fff" d="M0 0h16v16H0z"/><path d="m7 6v4h2v-4zm0 5v2h2v-2z" fill="#000"/></mask><g mask="url(#breeze-cut-Warning)"><path d="m8.0065001 2.0000269a0.75001881 0.74999832 0 0 0-0.6772669 0.414749l-5.2501316 10.499976a0.75001881 0.74999832 0 0 0 0.6712668 1.085248h10.500264a0.75001881 0.74999832 0 0 0 0.671266-1.085248l-5.2501312-10.499976a0.75001881 0.74999832 0 0 0-0.6652667-0.414749z"/></g>'
)

/** actions/16/window-close */
export const X = breeze(
  '<g stroke-linecap="square"><path d="m4 4 8 8m-8 0 8-8"/><path d="M 4,3.1523438 3.1523438,4 7.1523437,8 3.1523438,12 4,12.847656 8,8.8476563 12,12.847656 12.847656,12 8.8476563,8 12.847656,4 12,3.1523438 8,7.1523437 Z"/></g>'
)

/** Three layers stacked: TERRA's Layers. */
export const LineLayers = line(
  `<path d="M8 2.5 L13.5 5.5 L8 8.5 L2.5 5.5 Z" ${STROKE}/><path d="M2.5 8.5 L8 11.5 L13.5 8.5" ${STROKE}/><path d="M2.5 11.5 L8 14.5 L13.5 11.5" ${STROKE}/>`
)

/** The globe the photograph is of: TERRA's "Base: photograph". */
export const LineBasePhoto = line(
  `<circle cx="8" cy="8" r="6" ${STROKE}/><ellipse cx="8" cy="8" rx="2.6" ry="6" ${STROKE}/><path d="M2 8 H14 M3.1 5 H12.9 M3.1 11 H12.9" ${STROKE}/>`
)

/** A road, its centre line dashed: TERRA's "Base: streets". */
export const LineBaseStreets = line(
  `<path d="M2.5 14.5 L6.5 1.5 M13.5 14.5 L9.5 1.5" ${STROKE}/><path d="M8 13.5 V2.5" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="1.6 1.4"/>`
)

/** A satellite, sending down: TERRA's Imagery. */
export const LineImagery = line(
  `<rect x="1.5" y="4.5" width="4" height="2.5" rx="0.4" ${STROKE}/><rect x="10.5" y="4.5" width="4" height="2.5" rx="0.4" ${STROKE}/><path d="M3.5 4.5 V7 M12.5 4.5 V7 M5.5 5.75 H6.5 M9.5 5.75 H10.5" ${STROKE}/><rect x="6.5" y="2.5" width="3" height="6" rx="0.75" ${STROKE}/><path d="M5.75 11.25 Q8 13 10.25 11.25 M4 13.25 Q8 16 12 13.25" ${STROKE}/>`
)

/** A capital A and two lines of text beside it: names written on the map. */
export const LinePlaceNames = line(
  `<path d="M2 13.5 L5.5 2.5 L9 13.5 M3.25 9.5 H7.75" ${STROKE}/><path d="M11 6.5 H14 M11 9.5 H14 M11 12.5 H13" ${STROKE}/>`
)

/*
  The rail's glyphs. Compare, Settings and the pair that hides and shows the
  labels are TERRA's; Sample, Export and Files are drawn here, since TERRA has
  no icon for those words.
*/

/** Nine points, three of them ringed: some of the records, drawn out of all. */
export const LineSample = line(
  `<circle cx="4" cy="4" r="0.75" fill="currentColor"/><circle cx="8" cy="4" r="0.75" fill="currentColor"/><circle cx="12" cy="4" r="0.75" fill="currentColor"/><circle cx="4" cy="8" r="0.75" fill="currentColor"/><circle cx="8" cy="8" r="0.75" fill="currentColor"/><circle cx="12" cy="8" r="0.75" fill="currentColor"/><circle cx="4" cy="12" r="0.75" fill="currentColor"/><circle cx="8" cy="12" r="0.75" fill="currentColor"/><circle cx="12" cy="12" r="0.75" fill="currentColor"/><circle cx="4" cy="4" r="1.75" ${STROKE}/><circle cx="12" cy="8" r="1.75" ${STROKE}/><circle cx="8" cy="12" r="1.75" ${STROKE}/>`
)

/** Two results side by side, the arrow between them: TERRA's Compare. */
export const LineCompare = line(
  `<rect x="1.5" y="5.5" width="5.5" height="9.0" rx="1" ${STROKE}/><rect x="9" y="5.5" width="5.5" height="9.0" rx="1" ${STROKE}/><path d="M3.5 2.75 H12.5 M5 1.25 L3.5 2.75 L5 4.25 M11 1.25 L12.5 2.75 L11 4.25" ${STROKE}/>`
)

/**
 * A page, an arrow leaving it: TERRA's "Import an area" turned round, so the
 * two read as a pair.
 */
export const LineExport = line(
  `<defs><mask id="ln-export"><rect width="16" height="16" fill="#fff"/><rect x="6.2" y="6" width="9.8" height="7" fill="#000"/></mask></defs><g mask="url(#ln-export)"><path d="M8 1.5 H3.5 Q2.5 1.5 2.5 2.5 V13.5 Q2.5 14.5 3.5 14.5 H10 Q11 14.5 11 13.5 V4.5 Z" ${STROKE}/><path d="M8 1.5 V3.5 Q8 4.5 9 4.5 H11" ${STROKE}/></g><path d="M7.5 9.5 H14.5 M12 7 L14.5 9.5 L12 12" ${STROKE}/>`
)

/** Two pages, one behind the other: the files a project was made with. */
export const LineFiles = line(
  `<path d="M9.5 3.5 H5 Q4 3.5 4 4.5 V13.5 Q4 14.5 5 14.5 H11.5 Q12.5 14.5 12.5 13.5 V6.5 Z" ${STROKE}/><path d="M9.5 3.5 V5.5 Q9.5 6.5 10.5 6.5 H12.5" ${STROKE}/><path d="M6 3.5 V2.5 Q6 1.5 7 1.5 H13 Q14 1.5 14 2.5 V11.5 Q14 12.5 13 12.5 H12.5" ${STROKE}/>`
)

/** A gear: TERRA's Settings. */
export const LineSettings = line(
  `<path d="M12.663 7.094 L14.203 7.238 L14.203 8.762 L12.663 8.906 L11.938 10.656 L12.925 11.848 L11.848 12.925 L10.656 11.938 L8.906 12.663 L8.762 14.203 L7.238 14.203 L7.094 12.663 L5.344 11.938 L4.152 12.925 L3.075 11.848 L4.062 10.656 L3.337 8.906 L1.797 8.762 L1.797 7.238 L3.337 7.094 L4.062 5.344 L3.075 4.152 L4.152 3.075 L5.344 4.062 L7.094 3.337 L7.238 1.797 L8.762 1.797 L8.906 3.337 L10.656 4.062 L11.848 3.075 L12.925 4.152 L11.938 5.344 Z" ${STROKE}/><circle cx="8" cy="8" r="2" ${STROKE}/>`
)

/** The rail's column, the arrow going in: TERRA's "Hide the labels". */
export const LineLabelsHide = line(
  `<rect x="1.5" y="2.5" width="13.0" height="11.0" rx="1.5" ${STROKE}/><path d="M6 2.5 V13.5 M11 5.5 L8.5 8 L11 10.5" ${STROKE}/>`
)

/** The rail's column, the arrow coming out: TERRA's "Show the labels". */
export const LineLabelsShow = line(
  `<rect x="1.5" y="2.5" width="13.0" height="11.0" rx="1.5" ${STROKE}/><path d="M6 2.5 V13.5 M9 5.5 L11.5 8 L9 10.5" ${STROKE}/>`
)

/*
  TERRA's line icons for the rail and the settings (lineIcons.tsx there),
  copied value for value: the projects (an open folder), the open project of
  points (Explore's compass, since its page is the map), and signing in and
  out.
*/
export const LineFolderOpen = line(
  '<path d="M2.5 12.5 V3.5 Q2.5 2.5 3.5 2.5 H5.75 L7.25 4 H11.5 Q12.5 4 12.5 5 V6.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/><path d="M2.5 12.5 L4.5 7.5 Q4.75 6.5 5.75 6.5 H14 Q15 6.5 14.6 7.5 L12.5 12.5 Q12.25 13.5 11.25 13.5 H3.5 Q2.5 13.5 2.5 12.5 Z" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>'
)

export const LineExplore = line(
  '<circle cx="8" cy="8" r="6.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/><path d="M10.9 5.1 L8.85 8.85 L7.15 7.15 Z" fill="currentColor" stroke="currentColor" stroke-width="1" stroke-linejoin="round"/><path d="M5.1 10.9 L7.15 7.15 L8.85 8.85 Z" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>'
)

export const LineSignIn = line(
  '<path d="M9.5 2.5 H12.5 Q13.5 2.5 13.5 3.5 V12.5 Q13.5 13.5 12.5 13.5 H9.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/><path d="M2.5 8 H10.5 M8 5.5 L10.5 8 L8 10.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>'
)

export const LineSignOut = line(
  '<path d="M6.5 2.5 H3.5 Q2.5 2.5 2.5 3.5 V12.5 Q2.5 13.5 3.5 13.5 H6.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/><path d="M5.5 8 H13.5 M11 5.5 L13.5 8 L11 10.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>'
)

/*
  The image workspace's tools, drawn here in the same grammar: the arrow that
  selects, the four-way pan, the polygon whose vertices are pressed, the brush
  and the eraser that paint, the box around a vehicle, the magnifier, and the
  eye that shows a class or hides it.
*/

/** The select tool: an arrow. */
export const LineCursor = line(
  `<path d="M4 2.5 V12.5 L6.6 10 L8.3 13.5 L10 12.7 L8.4 9.4 L11.8 9.1 Z" ${STROKE}/>`
)

/** The pan tool: arrows to all four sides. */
export const LinePan = line(
  `<path d="M8 2.5 V13.5 M2.5 8 H13.5 M6.2 4.3 L8 2.5 L9.8 4.3 M6.2 11.7 L8 13.5 L9.8 11.7 M4.3 6.2 L2.5 8 L4.3 9.8 M11.7 6.2 L13.5 8 L11.7 9.8" ${STROKE}/>`
)

/** The polygon tool: a closed region with a vertex at each corner. */
export const LinePolygon = line(
  `<path d="M8 2.5 L13 6.3 L11.2 12.2 L4.8 12.2 L3 6.3 Z" ${STROKE}/><circle cx="8" cy="2.5" r="1.2" fill="currentColor"/><circle cx="13" cy="6.3" r="1.2" fill="currentColor"/><circle cx="11.2" cy="12.2" r="1.2" fill="currentColor"/><circle cx="4.8" cy="12.2" r="1.2" fill="currentColor"/><circle cx="3" cy="6.3" r="1.2" fill="currentColor"/>`
)

/** The brush tool: a handle over a tip. */
export const LineBrush = line(
  `<path d="M9.8 2.8 L13.2 6.2 L7.2 12.2 L3.2 12.8 L3.8 8.8 Z" ${STROKE}/><path d="M8.2 4.4 L11.6 7.8" ${STROKE}/>`
)

/** The eraser tool: a block with its rubbed edge. */
export const LineEraser = line(
  `<path d="M3 9 L8.5 3.5 Q9.5 2.5 10.5 3.5 L12.5 5.5 Q13.5 6.5 12.5 7.5 L7 13 H4 L2 11 Z" ${STROKE}/><path d="M6 6 L10 10" ${STROKE}/>`
)

/** The bounding box tool: the four corners of a frame. */
export const LineBox = line(
  `<path d="M2.5 5.5 V2.5 H5.5 M10.5 2.5 H13.5 V5.5 M13.5 10.5 V13.5 H10.5 M5.5 13.5 H2.5 V10.5" ${STROKE}/><path d="M6 8 H10 M8 6 V10" ${STROKE}/>`
)

/** The zoom tool: a magnifier over the detail. */
export const LineZoom = line(
  `<circle cx="7" cy="7" r="4" ${STROKE}/><path d="M10 10 L13.5 13.5 M5 7 H9 M7 5 V9" ${STROKE}/>`
)

/** The blur tool: the few large samples a face is reduced to. */
export const LineBlur = line(
  `<rect x="2.5" y="2.5" width="11" height="11" ${STROKE}/><rect x="2.5" y="2.5" width="3.6" height="3.6" fill="currentColor" opacity=".35"/><rect x="7.4" y="2.5" width="2.4" height="2.4" fill="currentColor" opacity=".55"/><rect x="10.6" y="5.9" width="2.9" height="2.9" fill="currentColor" opacity=".35"/><rect x="5.1" y="7.4" width="3.4" height="3.4" fill="currentColor" opacity=".55"/><rect x="2.5" y="10.7" width="2.4" height="2.8" fill="currentColor" opacity=".35"/><rect x="10.6" y="10.6" width="2.9" height="2.9" fill="currentColor" opacity=".55"/>`
)

/** A class is shown over the frame. */
export const LineEye = line(
  `<path d="M1.5 8 C3.5 4.5 5.7 3 8 3 C10.3 3 12.5 4.5 14.5 8 C12.5 11.5 10.3 13 8 13 C5.7 13 3.5 11.5 1.5 8 Z" ${STROKE}/><circle cx="8" cy="8" r="2" ${STROKE}/>`
)

/** A class is hidden, its eye struck through. */
export const LineEyeOff = line(
  `<path d="M1.5 8 C3.5 4.5 5.7 3 8 3 C10.3 3 12.5 4.5 14.5 8 C12.5 11.5 10.3 13 8 13 C5.7 13 3.5 11.5 1.5 8 Z" ${STROKE}/><circle cx="8" cy="8" r="2" ${STROKE}/><path d="M2.5 13.5 L13.5 2.5" ${STROKE}/>`
)

/** actions/16/user */
export const User = breeze(
  '<path d="m429.71429 533.79074a3 3 0 0 0 -3 3 3 3 0 0 0 3 3 3 3 0 0 0 3 -3 3 3 0 0 0 -3 -3m0 1a2 2 0 0 1 2 2 2 2 0 0 1 -2 2 2 2 0 0 1 -2 -2 2 2 0 0 1 2 -2m0 6a5 4.5 0 0 0 -5 4.5 5 4.5 0 0 0 .0332 .5h9.93a5 4.5 0 0 0 .0371 -.5 5 4.5 0 0 0 -5 -4.5m.00005 1a4 3.5 0 0 1 3.95508 3h-7.91a4 3.5 0 0 1 3.95508 -3" transform="translate(-421.71-531.79)"/>'
)

/* The glyphs the profile uses, copied from TERRA (icons.tsx and lineIcons.tsx there). */

/** devices/16/camera-photo */
export const Camera = breeze(
  '<path d="M 11 2 L 11 3 L 1 3 L 1 13 L 15 13 L 15 3 L 14 3 L 14 2 L 11 2 z M 2 4 L 14 4 L 14 12 L 2 12 L 2 4 z M 6 5 A 3 3 0 0 0 3 8 A 3 3 0 0 0 6 11 A 3 3 0 0 0 9 8 A 3 3 0 0 0 6 5 z M 6 6 A 2 2 0 0 1 8 8 A 2 2 0 0 1 6 10 A 2 2 0 0 1 4 8 A 2 2 0 0 1 6 6 z"/>'
)

/** status/16/process-working-symbolic */
export const CircleNotch = breeze(
  '<path d="m7.3085938 2c-0.1278459 0-0.2324219 0.102623-0.2324219 0.2304688l-0.4082031 1.8398437c-0.1735519 0.0578594-0.3433921 0.1268202-0.5078126 0.2070313l-1.5859374-1.0097657c-0.1078591-0.06864-0.2357706-0.090401-0.3261719 0l-0.9804688 0.9804688c-0.090401 0.0904-0.090401 0.2357719 0 0.3261719l1.0117188 1.5898437c-0.0810224 0.1634737-0.1501348 0.3312072-0.2089844 0.5039063l-1.8398437 0.4082031c-0.1278457 0-0.2304688 0.1045759-0.2304688 0.2324219v1.3828124c0 0.127846 0.1056672 0.2046879 0.2304688 0.2324219l1.8398437 0.4082031c0.056982 0.1710104 0.1244331 0.3378304 0.203125 0.5l-1.0136719 1.5937498c-0.06864 0.107859-0.090401 0.235771 0 0.326172l0.9785156 0.980469c0.090401 0.0904 0.2377237 0.0904 0.328125 0l1.59375-1.015625c0.1648671 0.08213 0.3335122 0.153348 0.5078126 0.212891l0.4082031 1.839843c0 0.127846 0.1045761 0.230469 0.2324219 0.230469h1.3828124c0.1278457 0 0.2046884-0.105668 0.2324219-0.230469l0.4082031-1.839843c0.1735519-0.05786 0.3433919-0.126821 0.5078126-0.207032l1.5859372 1.009766c0.0904 0.0904 0.23577 0.0904 0.326172 0l0.980469-0.980469c0.0904-0.0904 0.06864-0.218313 0-0.326172l-1.011719-1.5898435c0.08102-0.163474 0.150135-0.3312067 0.208985-0.5039063l1.839843-0.4082031c0.124802-0.0277339 0.230469-0.1045758 0.230469-0.2324219v-1.3828124c0-0.127846-0.102623-0.2324219-0.230469-0.2324219l-1.839843-0.4082031c-0.058477-0.1757657-0.129548-0.3472727-0.210938-0.5136719l1.005859-1.5800781c0.0904-0.0904 0.0904-0.2357699 0-0.3261719l-0.978515-0.9804688c-0.0904-0.090401-0.218313-0.06864-0.326172 0l-1.5878908 1.0097657c-0.1620565-0.080227-0.3288785-0.1485836-0.5-0.2070313l-0.4082031-1.8398437c-0.027734-0.1248015-0.1045761-0.2304688-0.2324219-0.2304688h-1.3828124zm0.6914062 4a2 2 0 0 1 2 2 2 2 0 0 1-2 2 2 2 0 0 1-2-2 2 2 0 0 1 2-2z"/>'
)

/** actions/16/document-import */
export const UploadSimple = breeze(
  '<path d="M 13 5 L 13 12 L 8.91406 12 L 10.5352 13.6211 L 9.82812 14.3281 L 7 11.5 L 9.82812 8.67188 L 10.5352 9.37891 L 8.91406 11 L 12 11 L 12 6 L 9 6 L 9 3 L 4 3 L 4 13 L 7 13 L 7 14 L 3 14 L 3 2 L 10 2 L 13 5 Z"/>'
)

/** actions/16/insert-image */
export const ImageSquare = breeze(
  '<path d="M 2 2 L 2 13.28125 L 2 14 L 8 14 L 8 10 L 7.65625 10.34375 L 6.3125 9 L 6.28125 9 L 3 12.28125 L 3 3 L 13 3 L 13 8 L 14 8 L 14 2 L 2 2 z M 6 4 C 4.8954305 4 4 4.8954305 4 6 C 4 7.1045695 4.8954305 8 6 8 C 7.1045695 8 8 7.1045695 8 6 C 8 4.8954305 7.1045695 4 6 4 z M 11 9 L 11 11 L 9 11 L 9 12 L 11 12 L 11 14 L 12 14 L 12 12 L 14 12 L 14 11 L 12 11 L 12 9 L 11 9 z"/>'
)

export const LineSave = line(
  '<path d="M2.5 3.5 Q2.5 2.5 3.5 2.5 H11 L13.5 5 V12.5 Q13.5 13.5 12.5 13.5 H3.5 Q2.5 13.5 2.5 12.5 Z" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/><path d="M5 2.5 V5.5 H10 V2.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/><rect x="4.5" y="8.5" width="7" height="5" rx="0.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>'
)

export const LineDelete = line(
  '<path d="M2.5 4.5 H13.5 M6.25 4.5 V2.5 H9.75 V4.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/><path d="M4 4.5 L4.75 13.5 Q4.85 14.5 5.85 14.5 H10.15 Q11.15 14.5 11.25 13.5 L12 4.5" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/><path d="M6.75 7 V12 M9.25 7 V12" fill="none" stroke="currentColor" stroke-width="1" stroke-linecap="round" stroke-linejoin="round"/>'
)
