/*
  The marks over the frame, drawn in screen pixels so labels and handles keep
  their size at every zoom while the geometry stays in image pixels. Masks are
  painted into a scratch canvas at the frame's resolution and composited, so an
  eraser stroke removes from its own mask and from nothing under it.
*/

import {
  boxFromPoints,
  shapeBounds,
  type Draft,
  type Instance,
  type MaskShape,
  type Stroke,
} from "@/lib/annotations"
import { taxonomyClass } from "@/lib/taxonomy"
import type { Point, Size, Viewport } from "@/lib/viewport"

export interface DrawOptions {
  view: Viewport
  size: Size
  instances: Instance[]
  selectedId: number | null
  hidden: ReadonlySet<string>
  draft: Draft | null
  hover: Point | null
  activeColor: string
}

const INK = "rgba(10, 12, 15, 0.88)"
const PAPER = "#f4f4f5"
const FALLBACK = "#d4d4d8"

export function drawAnnotations(
  ctx: CanvasRenderingContext2D,
  scratch: HTMLCanvasElement,
  options: DrawOptions
): void {
  const { size } = options
  if (size.width <= 0 || size.height <= 0) return
  ctx.clearRect(0, 0, size.width, size.height)

  const visible = options.instances.filter(
    (instance) => !options.hidden.has(instance.classKey)
  )
  const selected =
    visible.find((instance) => instance.id === options.selectedId) ?? null

  for (const instance of visible) {
    if (instance !== selected) drawInstance(ctx, scratch, options, instance, false)
  }
  if (selected) drawInstance(ctx, scratch, options, selected, true)
  if (options.draft) drawDraft(ctx, options)
}

function drawInstance(
  ctx: CanvasRenderingContext2D,
  scratch: HTMLCanvasElement,
  options: DrawOptions,
  instance: Instance,
  selected: boolean
): void {
  const color = taxonomyClass(instance.classKey)?.color ?? FALLBACK
  const { view } = options

  if (instance.shape.kind === "mask") {
    drawMask(ctx, scratch, options, instance.shape, color)
    if (selected) {
      const bounds = shapeBounds(instance.shape)
      if (bounds) {
        ctx.save()
        ctx.translate(view.x, view.y)
        ctx.scale(view.scale, view.scale)
        drawSelectionBounds(
          ctx,
          bounds.x,
          bounds.y,
          bounds.width,
          bounds.height,
          view.scale
        )
        ctx.restore()
      }
    }
    drawLabel(ctx, options, instance, color, selected)
    return
  }

  ctx.save()
  ctx.translate(view.x, view.y)
  ctx.scale(view.scale, view.scale)
  if (instance.shape.kind === "polygon") {
    drawPolygon(ctx, instance.shape.points, color, selected, view.scale)
  } else {
    const shape = instance.shape
    ctx.beginPath()
    ctx.rect(shape.x, shape.y, shape.width, shape.height)
    paintRegion(ctx, color, selected, view.scale)
  }
  ctx.restore()

  drawLabel(ctx, options, instance, color, selected)
}

function drawPolygon(
  ctx: CanvasRenderingContext2D,
  points: Point[],
  color: string,
  selected: boolean,
  scale: number
): void {
  if (points.length === 0) return
  ctx.beginPath()
  ctx.moveTo(points[0].x, points[0].y)
  for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y)
  ctx.closePath()
  paintRegion(ctx, color, selected, scale)
  if (selected) {
    ctx.fillStyle = PAPER
    for (const point of points) {
      ctx.beginPath()
      ctx.arc(point.x, point.y, 3.5 / scale, 0, Math.PI * 2)
      ctx.fill()
    }
  }
}

function paintRegion(
  ctx: CanvasRenderingContext2D,
  color: string,
  selected: boolean,
  scale: number
): void {
  ctx.globalAlpha = 0.24
  ctx.fillStyle = color
  ctx.fill("evenodd")
  ctx.globalAlpha = 1
  ctx.lineWidth = (selected ? 2.5 : 1.5) / scale
  ctx.strokeStyle = selected ? PAPER : color
  ctx.stroke()
}

function drawMask(
  ctx: CanvasRenderingContext2D,
  scratch: HTMLCanvasElement,
  options: DrawOptions,
  shape: MaskShape,
  color: string
): void {
  const { view, size } = options
  const dpr = window.devicePixelRatio || 1
  const width = Math.max(1, Math.round(size.width * dpr))
  const height = Math.max(1, Math.round(size.height * dpr))
  if (scratch.width !== width) scratch.width = width
  if (scratch.height !== height) scratch.height = height
  const sctx = scratch.getContext("2d")
  if (!sctx) return

  sctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  sctx.clearRect(0, 0, size.width, size.height)
  sctx.save()
  sctx.translate(view.x, view.y)
  sctx.scale(view.scale, view.scale)
  for (const stroke of shape.strokes) {
    sctx.globalCompositeOperation = stroke.erase ? "destination-out" : "source-over"
    sctx.strokeStyle = color
    sctx.fillStyle = color
    paintStroke(sctx, stroke, view.scale)
  }
  sctx.globalCompositeOperation = "source-over"
  sctx.restore()

  ctx.save()
  ctx.globalAlpha = 0.48
  ctx.drawImage(scratch, 0, 0, size.width, size.height)
  ctx.restore()
}

function paintStroke(
  ctx: CanvasRenderingContext2D,
  stroke: Stroke,
  scale: number
): void {
  const radius = Math.max(stroke.radius, 0.5 / scale)
  ctx.lineWidth = radius * 2
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  if (stroke.points.length === 1) {
    ctx.beginPath()
    ctx.arc(stroke.points[0].x, stroke.points[0].y, radius, 0, Math.PI * 2)
    ctx.fill()
    return
  }
  ctx.beginPath()
  ctx.moveTo(stroke.points[0].x, stroke.points[0].y)
  for (let i = 1; i < stroke.points.length; i++) {
    ctx.lineTo(stroke.points[i].x, stroke.points[i].y)
  }
  ctx.stroke()
}

function drawSelectionBounds(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  scale: number
): void {
  ctx.save()
  ctx.strokeStyle = PAPER
  ctx.lineWidth = 1.5 / scale
  ctx.setLineDash([5 / scale, 4 / scale])
  ctx.strokeRect(x, y, width, height)
  ctx.restore()
}

function drawLabel(
  ctx: CanvasRenderingContext2D,
  options: DrawOptions,
  instance: Instance,
  color: string,
  selected: boolean
): void {
  const bounds = shapeBounds(instance.shape)
  if (!bounds) return
  const { view, size } = options
  const name = taxonomyClass(instance.classKey)?.label ?? instance.classKey
  const text = `#${instance.id} ${name}`
  ctx.save()
  ctx.font = "600 10px 'JetBrains Mono Variable', ui-monospace, monospace"
  ctx.textBaseline = "middle"
  const width = Math.ceil(ctx.measureText(text).width) + 17
  const height = 16
  const left = view.x + bounds.x * view.scale
  const top = view.y + bounds.y * view.scale
  const x = Math.min(Math.max(2, left), Math.max(2, size.width - width - 2))
  let y = top - height - 4
  if (y < 2) y = Math.min(Math.max(2, top + 4), size.height - height - 2)

  roundedRect(ctx, x, y, width, height, 3)
  ctx.fillStyle = INK
  ctx.fill()
  ctx.strokeStyle = selected ? PAPER : "rgba(255, 255, 255, 0.18)"
  ctx.lineWidth = 1
  ctx.stroke()
  ctx.fillStyle = color
  ctx.fillRect(x + 5, y + 5, 6, 6)
  ctx.fillStyle = PAPER
  ctx.fillText(text, x + 15, y + height / 2 + 0.5)
  ctx.restore()
}

function roundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  ctx.beginPath()
  ctx.moveTo(x + radius, y)
  ctx.arcTo(x + width, y, x + width, y + height, radius)
  ctx.arcTo(x + width, y + height, x, y + height, radius)
  ctx.arcTo(x, y + height, x, y, radius)
  ctx.arcTo(x, y, x + width, y, radius)
  ctx.closePath()
}

function drawDraft(ctx: CanvasRenderingContext2D, options: DrawOptions): void {
  const draft = options.draft
  if (!draft) return
  const { view } = options
  const color =
    draft.kind === "blur" || (draft.kind === "stroke" && draft.erase)
      ? PAPER
      : options.activeColor
  ctx.save()
  ctx.translate(view.x, view.y)
  ctx.scale(view.scale, view.scale)
  ctx.strokeStyle = color
  ctx.fillStyle = color

  if (draft.kind === "polygon") {
    const points = draft.points
    if (points.length > 0) {
      ctx.beginPath()
      ctx.moveTo(points[0].x, points[0].y)
      for (let i = 1; i < points.length; i++) ctx.lineTo(points[i].x, points[i].y)
      if (options.hover) ctx.lineTo(options.hover.x, options.hover.y)
      ctx.lineWidth = 1.5 / view.scale
      ctx.setLineDash([6 / view.scale, 4 / view.scale])
      ctx.stroke()
      ctx.setLineDash([])
      if (points.length >= 3) {
        ctx.globalAlpha = 0.12
        ctx.fill()
        ctx.globalAlpha = 1
      }
      for (const point of points) {
        ctx.beginPath()
        ctx.arc(point.x, point.y, 3.5 / view.scale, 0, Math.PI * 2)
        ctx.fill()
      }
      if (options.hover && points.length >= 2) {
        ctx.globalAlpha = 0.45
        ctx.beginPath()
        ctx.moveTo(options.hover.x, options.hover.y)
        ctx.lineTo(points[0].x, points[0].y)
        ctx.setLineDash([3 / view.scale, 4 / view.scale])
        ctx.stroke()
        ctx.setLineDash([])
        ctx.globalAlpha = 1
      }
    }
  } else if (draft.kind === "box" || draft.kind === "blur") {
    const box = boxFromPoints(draft.start, draft.current)
    ctx.globalAlpha = 0.15
    ctx.fillRect(box.x, box.y, box.width, box.height)
    ctx.globalAlpha = 1
    ctx.lineWidth = 1.5 / view.scale
    ctx.setLineDash([6 / view.scale, 4 / view.scale])
    ctx.strokeRect(box.x, box.y, box.width, box.height)
    ctx.setLineDash([])
  } else {
    ctx.globalAlpha = 0.7
    paintStroke(ctx, draft, view.scale)
    ctx.globalAlpha = 1
  }
  ctx.restore()
}
