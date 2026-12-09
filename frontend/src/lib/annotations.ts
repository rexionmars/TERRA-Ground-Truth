/*
  The marks an annotator draws over a frame and the arithmetic that finds the
  one under the pointer. An instance is one object — a polygon, a box or a mask
  painted with the brush — with its own class and an id the frame never reuses.
  Geometry is in image pixels, so a mark stays on the feature at every zoom.
*/

import type { Point } from "@/lib/viewport"
import { isVehicleClassKey } from "@/lib/taxonomy"

/** One pass of the brush or the eraser; the eraser removes from its mask. */
export interface Stroke {
  /** The spine of the stroke, in image pixels. */
  points: Point[]
  /** Half the width, in image pixels. */
  radius: number
  erase: boolean
}

export interface PolygonShape {
  kind: "polygon"
  points: Point[]
}

export interface BoxShape {
  kind: "box"
  x: number
  y: number
  width: number
  height: number
}

export interface MaskShape {
  kind: "mask"
  strokes: Stroke[]
}

export type InstanceShape = PolygonShape | BoxShape | MaskShape

/** One object of the frame: a class and the region it covers. */
export interface Instance {
  id: number
  classKey: string
  shape: InstanceShape
  vehicleStatus?: "stuck" | "passing"
  difficulty?: string
  interventions?: string[]
  recoveryVehicleId?: number
}

export const ANNOTATION_FORMAT_VERSION = 3

export interface AnnotationSet {
  version: 1 | 2 | typeof ANNOTATION_FORMAT_VERSION
  instances: Instance[]
}

/** A mark being drawn, before it becomes an instance. */
export type Draft =
  | { kind: "polygon"; points: Point[] }
  | { kind: "box"; start: Point; current: Point }
  | { kind: "blur"; start: Point; current: Point }
  | { kind: "stroke"; points: Point[]; radius: number; erase: boolean }

export interface Bounds {
  x: number
  y: number
  width: number
  height: number
}

/** Whether a point lies inside a polygon, by the even–odd rule. */
export function pointInPolygon(p: Point, points: Point[]): boolean {
  if (points.length < 3) return false
  let inside = false
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i]
    const b = points[j]
    if (
      a.y > p.y !== b.y > p.y &&
      p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x
    )
      inside = !inside
  }
  return inside
}

/** The distance from a point to a segment, in image pixels. */
export function distanceToSegment(p: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const length = dx * dx + dy * dy
  if (length === 0) return Math.hypot(p.x - a.x, p.y - a.y)
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length))
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
}

/** The shortest distance from a point to a line of points. */
function distanceToLine(p: Point, points: Point[], closed: boolean): number {
  if (points.length === 0) return Infinity
  if (points.length === 1) return Math.hypot(p.x - points[0].x, p.y - points[0].y)
  let best = Infinity
  for (let i = 1; i < points.length; i++) {
    const d = distanceToSegment(p, points[i - 1], points[i])
    if (d < best) best = d
  }
  if (closed && points.length > 2) {
    const d = distanceToSegment(p, points[points.length - 1], points[0])
    if (d < best) best = d
  }
  return best
}

export function hitShape(shape: InstanceShape, p: Point, tolerance = 0): boolean {
  switch (shape.kind) {
    case "box":
      return (
        p.x >= shape.x - tolerance &&
        p.x <= shape.x + shape.width + tolerance &&
        p.y >= shape.y - tolerance &&
        p.y <= shape.y + shape.height + tolerance
      )
    case "polygon":
      return (
        pointInPolygon(p, shape.points) ||
        distanceToLine(p, shape.points, true) <= tolerance
      )
    case "mask":
      return shape.strokes.some(
        (s) => distanceToLine(p, s.points, false) <= s.radius + tolerance
      )
  }
}

/**
 * The topmost instance under a point, or null. A hidden class is skipped: what
 * the canvas does not draw cannot be picked either.
 */
export function instanceAt(
  instances: Instance[],
  p: Point,
  hidden: ReadonlySet<string>,
  tolerance = 0
): Instance | null {
  for (let i = instances.length - 1; i >= 0; i--) {
    const instance = instances[i]
    if (hidden.has(instance.classKey)) continue
    if (hitShape(instance.shape, p, tolerance)) return instance
  }
  return null
}

/** The topmost mask under a point, or null. Geometry above it is looked past. */
export function maskAt(
  instances: Instance[],
  p: Point,
  hidden: ReadonlySet<string>
): Instance | null {
  for (let i = instances.length - 1; i >= 0; i--) {
    const instance = instances[i]
    if (hidden.has(instance.classKey) || instance.shape.kind !== "mask") continue
    if (hitShape(instance.shape, p)) return instance
  }
  return null
}

/** The rectangle a shape covers, in image pixels, or null when it covers none. */
export function shapeBounds(shape: InstanceShape): Bounds | null {
  if (shape.kind === "box") {
    return { x: shape.x, y: shape.y, width: shape.width, height: shape.height }
  }
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const add = (p: Point, radius: number) => {
    minX = Math.min(minX, p.x - radius)
    minY = Math.min(minY, p.y - radius)
    maxX = Math.max(maxX, p.x + radius)
    maxY = Math.max(maxY, p.y + radius)
  }
  if (shape.kind === "polygon") {
    for (const p of shape.points) add(p, 0)
  } else {
    for (const stroke of shape.strokes) {
      if (stroke.erase) continue
      for (const p of stroke.points) add(p, stroke.radius)
    }
  }
  if (!Number.isFinite(minX)) return null
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY }
}

/** A box from the two corners a drag passed through, in either direction. */
export function boxFromPoints(a: Point, b: Point): BoxShape {
  return {
    kind: "box",
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  }
}

/**
 * A polygon without repeated neighbouring points. A double click adds the
 * point under it twice before the second click closes the polygon; the copy
 * is dropped, and so is a last point equal to the first.
 */
export function cleanPolygon(points: Point[], epsilon: number): Point[] {
  const out: Point[] = []
  for (const p of points) {
    const last = out[out.length - 1]
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) > epsilon) out.push(p)
  }
  while (
    out.length > 1 &&
    Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) <=
      epsilon
  )
    out.pop()
  return out
}

/** A copy of the list with its instance of `id` carrying another class. */
export function setInstanceClass(
  instances: Instance[],
  id: number,
  classKey: string
): Instance[] {
  const updated = instances.map((instance) => {
    if (instance.id !== id) return instance
    const next = { ...instance, classKey }
    if (!isVehicleClassKey(classKey)) {
      delete next.vehicleStatus
      delete next.difficulty
      delete next.interventions
      delete next.recoveryVehicleId
    }
    return next
  })

  return updated.map((instance) => {
    const source = updated.find(
      (candidate) => candidate.id === instance.recoveryVehicleId
    )
    if (
      instance.recoveryVehicleId !== undefined &&
      (!source ||
        !isVehicleClassKey(source.classKey) ||
        !isTowAllowed(source.classKey, instance.classKey))
    ) {
      const next = { ...instance }
      delete next.recoveryVehicleId
      return next
    }
    return instance
  })
}

/** A copy of the list with vehicle-specific answers set on the instance. */
export function setInstanceVehicleAssessment(
  instances: Instance[],
  id: number,
  assessment: Pick<
    Instance,
    "vehicleStatus" | "difficulty" | "interventions" | "recoveryVehicleId"
  >
): Instance[] {
  return instances.map((instance) =>
    instance.id === id ? { ...instance, ...assessment } : instance
  )
}

export function isTowAllowed(sourceClass: string, targetClass: string): boolean {
  return !(sourceClass === "atv" && targetClass === "loaded_truck")
}

/** A copy of the list without the instance of `id`. */
export function removeInstance(instances: Instance[], id: number): Instance[] {
  return instances
    .filter((instance) => instance.id !== id)
    .map((instance) => {
      if (instance.recoveryVehicleId !== id) return instance
      const next = { ...instance }
      delete next.recoveryVehicleId
      return next
    })
}

/** A copy of the list with a stroke added to the mask of `id`. */
export function appendStroke(
  instances: Instance[],
  id: number,
  stroke: Stroke
): Instance[] {
  return instances.map((instance) => {
    if (instance.id !== id || instance.shape.kind !== "mask") return instance
    return {
      ...instance,
      shape: { ...instance.shape, strokes: [...instance.shape.strokes, stroke] },
    }
  })
}
