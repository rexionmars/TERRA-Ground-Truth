import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type MouseEvent,
  type PointerEvent,
  type Ref,
} from "react"
import type { Tool } from "@/components/segmentation/ToolRail"
import { drawAnnotations } from "@/components/segmentation/drawAnnotations"
import { cn } from "@/components/ui"
import {
  boxFromPoints,
  cleanPolygon,
  instanceAt,
  type BoxShape,
  type Draft,
  type Instance,
} from "@/lib/annotations"
import { drawBlurRegion, MIN_REGION, type Rect } from "@/lib/blurRegions"
import {
  actualSizeViewport,
  clampPan,
  fitViewport,
  panBy,
  screenToImage,
  zoomAt,
  type Point,
  type Size,
  type Viewport,
} from "@/lib/viewport"

export interface ImageCanvasHandle {
  /** Zoom around the centre of the container, as the buttons do. */
  zoomBy: (factor: number) => void
  fit: () => void
  actualSize: () => void
  /** Closes the polygon being drawn; false when there is none. */
  finishDraft: () => boolean
  /** Drops the mark being drawn; false when there is none. */
  cancelDraft: () => boolean
  /** The frame with the pending blur regions, as a full-resolution PNG. */
  blurPNG: () => string | null
}

/** How much one wheel notch or button press changes the zoom. */
const ZOOM_STEP = 1.5

/** The brush's radius on screen, turned into image pixels at the current zoom. */
const BRUSH_RADIUS = 12
const EMPTY_INSTANCES: Instance[] = []
const EMPTY_HIDDEN = new Set<string>()

type Gesture =
  | { pointerId: number; kind: "box" }
  | { pointerId: number; kind: "blur" }
  | { pointerId: number; kind: "stroke" }

/**
 * The frame, drawn at the current zoom over the container's sunken ground,
 * with the instances over it. The pointer zooms at the wheel and pans with
 * space, the middle button or the pan tool; the chosen tool then selects,
 * draws a polygon or a box, paints and erases a mask, or marks a region of the
 * image to blur. The image's own pixels are reported for the status bar.
 *
 * The canvases are sized in device pixels and drawn in CSS pixels, so the
 * frame stays sharp on a Retina screen; above 100 % the image is not smoothed,
 * so a pixel is a square of pixels. Geometry is reported in image pixels, so
 * the workspace keeps marks on the feature at any zoom.
 */
export function ImageCanvas({
  ref,
  src,
  tool,
  instances,
  selectedId,
  hidden,
  activeColor,
  blurRegions,
  onSelect,
  onInstanceContextMenu,
  onPolygon,
  onBox,
  onStroke,
  onBlurRegion,
  onScale,
  onCursor,
  onSize,
  onImageLoad,
}: {
  ref?: Ref<ImageCanvasHandle>
  src: string
  tool: Tool
  instances: Instance[]
  selectedId: number | null
  hidden: ReadonlySet<string>
  activeColor: string
  /** Pending blur rectangles, in image pixels. */
  blurRegions: Rect[]
  onSelect: (id: number | null) => void
  onInstanceContextMenu: (id: number, x: number, y: number) => void
  onPolygon: (points: Point[]) => void
  onBox: (box: BoxShape) => void
  onStroke: (points: Point[], radius: number, erase: boolean) => void
  onBlurRegion: (region: Rect) => void
  onScale: (scale: number) => void
  onCursor: (point: Point | null) => void
  onSize: (size: Size) => void
  /** Called once a newly given frame has been decoded. */
  onImageLoad?: () => void
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const overlayRef = useRef<HTMLCanvasElement>(null)
  const draftCanvasRef = useRef<HTMLCanvasElement>(null)
  const scratchRef = useRef<HTMLCanvasElement | null>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const viewportRef = useRef<Viewport | null>(null)
  const sizeRef = useRef<Size>({ width: 0, height: 0 })
  const dragRef = useRef<{ sx: number; sy: number; viewport: Viewport } | null>(null)
  const gestureRef = useRef<Gesture | null>(null)
  const draftRef = useRef<Draft | null>(null)
  const hoverRef = useRef(false)
  const onImageLoadRef = useRef(onImageLoad)
  onImageLoadRef.current = onImageLoad

  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })
  const [viewport, setViewport] = useState<Viewport | null>(null)
  const [holdingSpace, setHoldingSpace] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [hover, setHover] = useState<Point | null>(null)
  /** Where the pointer is on screen, for the brush's ring. */
  const [pointer, setPointer] = useState<Point | null>(null)
  const [error, setError] = useState("")

  useEffect(() => {
    sizeRef.current = size
    viewportRef.current = viewport
  }, [size, viewport])

  const updateDraft = (next: Draft | null) => {
    draftRef.current = next
    setDraft(next)
  }

  useEffect(() => {
    setError("")
    draftRef.current = null
    setDraft(null)
    gestureRef.current = null
    const img = new Image()
    img.onload = () => {
      const previous = imageRef.current
      const sameSize =
        previous !== null &&
        previous.naturalWidth === img.naturalWidth &&
        previous.naturalHeight === img.naturalHeight
      imageRef.current = img
      setImage(img)
      onSize({ width: img.naturalWidth, height: img.naturalHeight })
      /*
        A blurred frame replaces the one before it at the same size. Keeping
        the view leaves the annotator where they were, with their marks on the
        same ground; a frame of another size is fitted anew.
      */
      if (!sameSize) setViewport(null)
      onImageLoadRef.current?.()
    }
    img.onerror = () => setError("The frame image could not be read.")
    img.src = src
    return () => {
      img.onload = null
      img.onerror = null
    }
  }, [src, onSize])

  // A tool change drops a polygon half drawn, rather than leaving its points
  // to join the next mark.
  useEffect(() => {
    gestureRef.current = null
    updateDraft(null)
    setHover(null)
  }, [tool])

  // The container's size, so the image can be fitted into whatever the window
  // gives the workspace.
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const watch = new ResizeObserver((entries) => {
      const box = entries[0].contentRect
      setSize({ width: box.width, height: box.height })
    })
    watch.observe(host)
    return () => watch.disconnect()
  }, [])

  const imageSize = (): Size =>
    imageRef.current
      ? {
          width: imageRef.current.naturalWidth,
          height: imageRef.current.naturalHeight,
        }
      : { width: 0, height: 0 }

  // Fit once the picture and the container are both known; a resize after
  // that moves the view only as far as the image has to stay in sight.
  useEffect(() => {
    if (!image || size.width <= 0 || size.height <= 0) return
    setViewport((v) => (v ? v : fitViewport(imageSize(), size)))
  }, [image, size])

  useEffect(() => {
    if (!image || size.width <= 0 || size.height <= 0) return
    setViewport((v) => (v ? clampPan(v, imageSize(), size) : v))
  }, [image, size])

  useEffect(() => {
    if (viewport) onScale(viewport.scale)
  }, [viewport, onScale])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !image || !viewport || size.width <= 0) return
    const dpr = window.devicePixelRatio || 1
    const width = Math.max(1, Math.round(size.width * dpr))
    const height = Math.max(1, Math.round(size.height * dpr))
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, size.width, size.height)
    ctx.imageSmoothingEnabled = viewport.scale < 1
    ctx.drawImage(
      image,
      viewport.x,
      viewport.y,
      image.naturalWidth * viewport.scale,
      image.naturalHeight * viewport.scale
    )
    /*
      Pending blur regions are pixelated over the frame itself, from the same
      source and in the same way the final PNG is made. The dashed outline is
      only on screen: it shows what Apply would fix.
    */
    if (blurRegions.length > 0) {
      ctx.save()
      ctx.translate(viewport.x, viewport.y)
      ctx.scale(viewport.scale, viewport.scale)
      for (const region of blurRegions) drawBlurRegion(ctx, image, region)
      ctx.strokeStyle = "rgba(255, 255, 255, 0.65)"
      ctx.lineWidth = 1 / viewport.scale
      ctx.setLineDash([4 / viewport.scale, 3 / viewport.scale])
      for (const region of blurRegions)
        ctx.strokeRect(region.x, region.y, region.w, region.h)
      ctx.setLineDash([])
      ctx.restore()
    }
  }, [image, viewport, size, blurRegions])

  // Saved marks have their own canvas; pointer movement must not replay old mask strokes.
  useEffect(() => {
    const canvas = overlayRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    const width = Math.max(1, Math.round(size.width * dpr))
    const height = Math.max(1, Math.round(size.height * dpr))
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (!viewport || size.width <= 0 || size.height <= 0) {
      ctx.clearRect(0, 0, size.width, size.height)
      return
    }
    const scratch =
      scratchRef.current ?? (scratchRef.current = document.createElement("canvas"))
    drawAnnotations(ctx, scratch, {
      view: viewport,
      size,
      instances,
      selectedId,
      hidden,
      draft: null,
      hover: null,
      activeColor,
    })
  }, [viewport, size, instances, selectedId, hidden, activeColor])

  // Drafts are transient, so redraw them without touching saved annotations.
  useEffect(() => {
    const canvas = draftCanvasRef.current
    if (!canvas) return
    const dpr = window.devicePixelRatio || 1
    const width = Math.max(1, Math.round(size.width * dpr))
    const height = Math.max(1, Math.round(size.height * dpr))
    if (canvas.width !== width) canvas.width = width
    if (canvas.height !== height) canvas.height = height
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    if (!viewport || size.width <= 0 || size.height <= 0) {
      ctx.clearRect(0, 0, size.width, size.height)
      return
    }
    const scratch =
      scratchRef.current ?? (scratchRef.current = document.createElement("canvas"))
    drawAnnotations(ctx, scratch, {
      view: viewport,
      size,
      instances: EMPTY_INSTANCES,
      selectedId: null,
      hidden: EMPTY_HIDDEN,
      draft,
      hover,
      activeColor,
    })
  }, [viewport, size, draft, hover, activeColor])

  // The wheel is taken before the page can scroll, so a zoom over a detail
  // never moves the panel behind it.
  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const onWheel = (e: WheelEvent) => {
      e.preventDefault()
      const v = viewportRef.current
      if (!v || !imageRef.current || sizeRef.current.width <= 0) return
      const box = host.getBoundingClientRect()
      const next = zoomAt(
        v,
        e.clientX - box.left,
        e.clientY - box.top,
        Math.exp(-e.deltaY * 0.0015)
      )
      setViewport(clampPan(next, imageSize(), sizeRef.current))
    }
    host.addEventListener("wheel", onWheel, { passive: false })
    return () => host.removeEventListener("wheel", onWheel)
  }, [])

  // Space pans while it is held, as the map's tools do. It is left alone
  // when a field or a button has the focus, where the key has its own work.
  useEffect(() => {
    const inControl = (target: EventTarget | null) =>
      target instanceof HTMLElement &&
      target.closest("button, a, input, textarea, select, [contenteditable='true']") !==
        null
    const down = (e: globalThis.KeyboardEvent) => {
      if (e.code !== "Space" || inControl(e.target)) return
      if (gestureRef.current) return
      if (hoverRef.current) e.preventDefault()
      setHoldingSpace(true)
    }
    const up = (e: globalThis.KeyboardEvent) => {
      if (e.code === "Space") setHoldingSpace(false)
    }
    window.addEventListener("keydown", down)
    window.addEventListener("keyup", up)
    return () => {
      window.removeEventListener("keydown", down)
      window.removeEventListener("keyup", up)
    }
  }, [])

  const zoomCentre = (factor: number) => {
    const v = viewportRef.current
    const s = sizeRef.current
    if (!v || s.width <= 0) return
    const next = zoomAt(v, s.width / 2, s.height / 2, factor)
    setViewport(clampPan(next, imageSize(), s))
  }

  const fit = () => {
    if (!imageRef.current || sizeRef.current.width <= 0) return
    setViewport(fitViewport(imageSize(), sizeRef.current))
  }

  const actual = () => {
    if (!imageRef.current || sizeRef.current.width <= 0) return
    setViewport(actualSizeViewport(imageSize(), sizeRef.current))
  }

  const commitPolygon = () => {
    const d = draftRef.current
    if (!d || d.kind !== "polygon") return false
    const scale = viewportRef.current?.scale ?? 1
    const points = cleanPolygon(d.points, 0.5 / scale)
    updateDraft(null)
    if (points.length >= 3) onPolygon(points)
    return true
  }

  /** The full frame with every pending region pixelated, ready to be kept. */
  const blurPNG = () => {
    const img = imageRef.current
    if (!img) return null
    const canvas = document.createElement("canvas")
    canvas.width = img.naturalWidth
    canvas.height = img.naturalHeight
    const ctx = canvas.getContext("2d")
    if (!ctx) return null
    ctx.drawImage(img, 0, 0)
    for (const region of blurRegions) drawBlurRegion(ctx, img, region)
    return canvas.toDataURL("image/png")
  }

  useImperativeHandle(ref, () => ({
    zoomBy: zoomCentre,
    fit,
    actualSize: actual,
    finishDraft: commitPolygon,
    cancelDraft: () => {
      if (!draftRef.current) return false
      updateDraft(null)
      gestureRef.current = null
      return true
    },
    blurPNG,
  }))

  const at = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top }
  }

  const reportCursor = (sx: number, sy: number, v: Viewport) => {
    const img = imageRef.current
    if (!img) return
    const p = screenToImage(v, sx, sy)
    if (p.x >= 0 && p.y >= 0 && p.x <= img.naturalWidth && p.y <= img.naturalHeight)
      onCursor(p)
    else onCursor(null)
  }

  const insideImage = (p: Point): boolean => {
    const s = imageSize()
    return p.x >= 0 && p.y >= 0 && p.x <= s.width && p.y <= s.height
  }

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const v = viewportRef.current
    if (!v) return
    e.currentTarget.focus()
    const { x, y } = at(e)
    setPointer({ x, y })
    if (e.button === 1 || tool === "pan" || holdingSpace) {
      e.preventDefault()
      e.currentTarget.setPointerCapture(e.pointerId)
      dragRef.current = { sx: x, sy: y, viewport: v }
      setDragging(true)
      return
    }
    if (tool === "zoom" && e.button === 0) {
      const factor = e.altKey ? 1 / ZOOM_STEP : ZOOM_STEP
      const next = zoomAt(v, x, y, factor)
      setViewport(clampPan(next, imageSize(), sizeRef.current))
      return
    }
    if (e.button !== 0) return
    const p = screenToImage(v, x, y)
    if (!insideImage(p)) return

    if (tool === "select") {
      const hit = instanceAt(instances, p, hidden, 4 / v.scale)
      onSelect(hit ? hit.id : null)
      return
    }

    if (tool === "polygon") {
      const d = draftRef.current
      if (!d || d.kind !== "polygon") {
        updateDraft({ kind: "polygon", points: [p] })
        setHover(p)
        return
      }
      const first = d.points[0]
      if (
        d.points.length >= 3 &&
        Math.hypot(p.x - first.x, p.y - first.y) <= 8 / v.scale
      ) {
        commitPolygon()
        return
      }
      const last = d.points[d.points.length - 1]
      if (Math.hypot(p.x - last.x, p.y - last.y) > 1 / v.scale) {
        updateDraft({ kind: "polygon", points: [...d.points, p] })
      }
      setHover(p)
      return
    }

    if (tool === "box") {
      e.currentTarget.setPointerCapture(e.pointerId)
      gestureRef.current = { pointerId: e.pointerId, kind: "box" }
      updateDraft({ kind: "box", start: p, current: p })
      return
    }

    if (tool === "blur") {
      e.currentTarget.setPointerCapture(e.pointerId)
      gestureRef.current = { pointerId: e.pointerId, kind: "blur" }
      updateDraft({ kind: "blur", start: p, current: p })
      return
    }

    if (tool === "brush" || tool === "eraser") {
      e.currentTarget.setPointerCapture(e.pointerId)
      gestureRef.current = { pointerId: e.pointerId, kind: "stroke" }
      updateDraft({
        kind: "stroke",
        points: [p],
        radius: BRUSH_RADIUS / v.scale,
        erase: tool === "eraser",
      })
    }
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const v = viewportRef.current
    if (!v) return
    const { x, y } = at(e)
    setPointer({ x, y })
    reportCursor(x, y, v)
    const p = screenToImage(v, x, y)
    if (tool === "polygon") setHover(insideImage(p) ? p : null)

    const drag = dragRef.current
    if (drag) {
      const next = panBy(drag.viewport, x - drag.sx, y - drag.sy)
      setViewport(clampPan(next, imageSize(), sizeRef.current))
      return
    }

    const gesture = gestureRef.current
    const d = draftRef.current
    if (!gesture || !d) return
    if (
      (gesture.kind === "box" && d.kind === "box") ||
      (gesture.kind === "blur" && d.kind === "blur")
    ) {
      const s = imageSize()
      updateDraft({
        ...d,
        current: {
          x: Math.min(Math.max(p.x, 0), s.width),
          y: Math.min(Math.max(p.y, 0), s.height),
        },
      })
      return
    }
    if (gesture.kind === "stroke" && d.kind === "stroke" && insideImage(p)) {
      const last = d.points[d.points.length - 1]
      if (Math.hypot(p.x - last.x, p.y - last.y) > 1 / v.scale) {
        updateDraft({
          kind: "stroke",
          points: [...d.points, p],
          radius: d.radius,
          erase: d.erase,
        })
      }
    }
  }

  const release = (e: PointerEvent<HTMLDivElement>) => {
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId)
  }

  const onPointerUp = (e: PointerEvent<HTMLDivElement>) => {
    if (dragRef.current) {
      dragRef.current = null
      setDragging(false)
      release(e)
      return
    }
    const gesture = gestureRef.current
    if (!gesture) return
    gestureRef.current = null
    const d = draftRef.current
    const scale = viewportRef.current?.scale ?? 1
    if (d?.kind === "blur" && gesture.kind === "blur") {
      updateDraft(null)
      const box = boxFromPoints(d.start, d.current)
      if (box.width * scale >= MIN_REGION && box.height * scale >= MIN_REGION)
        onBlurRegion({ x: box.x, y: box.y, w: box.width, h: box.height })
    } else if (d?.kind === "box" && gesture.kind === "box") {
      updateDraft(null)
      const box = boxFromPoints(d.start, d.current)
      if (box.width >= 3 / scale && box.height >= 3 / scale) onBox(box)
    } else if (d?.kind === "stroke" && gesture.kind === "stroke") {
      updateDraft(null)
      onStroke(d.points, d.radius, d.erase)
    }
    release(e)
  }

  const onPointerCancel = (e: PointerEvent<HTMLDivElement>) => {
    dragRef.current = null
    setDragging(false)
    setPointer(null)
    gestureRef.current = null
    if (draftRef.current && draftRef.current.kind !== "polygon") updateDraft(null)
    release(e)
  }

  const onDoubleClick = (e: MouseEvent<HTMLDivElement>) => {
    if (tool !== "polygon") return
    e.preventDefault()
    commitPolygon()
  }

  const onContextMenu = (e: MouseEvent<HTMLDivElement>) => {
    const v = viewportRef.current
    if (!v) return
    const bounds = e.currentTarget.getBoundingClientRect()
    const x = e.clientX - bounds.left
    const y = e.clientY - bounds.top
    const p = screenToImage(v, x, y)
    if (!insideImage(p)) return
    const hit = instanceAt(instances, p, hidden, 4 / v.scale)
    if (!hit) return
    e.preventDefault()
    onInstanceContextMenu(hit.id, e.clientX, e.clientY)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === "+" || e.key === "=") {
      e.preventDefault()
      zoomCentre(ZOOM_STEP)
    } else if (e.key === "-" || e.key === "_") {
      e.preventDefault()
      zoomCentre(1 / ZOOM_STEP)
    } else if (e.key === "0") {
      e.preventDefault()
      fit()
    } else if (e.key === "1") {
      e.preventDefault()
      actual()
    }
  }

  const cursor = dragging
    ? "cursor-grabbing"
    : tool === "pan" || holdingSpace
      ? "cursor-grab"
      : tool === "zoom"
        ? "cursor-zoom-in"
        : tool === "select"
          ? "cursor-default"
          : tool === "brush" && pointer
            ? "cursor-none"
            : "cursor-crosshair"

  return (
    <div
      ref={hostRef}
      tabIndex={0}
      role="application"
      aria-label="Frame image"
      className={cn(
        "relative h-full w-full touch-none overflow-hidden bg-sunk outline-none",
        cursor
      )}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
      onContextMenu={onContextMenu}
      onPointerEnter={() => {
        hoverRef.current = true
      }}
      onPointerLeave={() => {
        hoverRef.current = false
        setPointer(null)
        onCursor(null)
        if (!gestureRef.current) setHover(null)
      }}
      onDoubleClick={onDoubleClick}
      onKeyDown={onKeyDown}
    >
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
      <canvas
        ref={overlayRef}
        className="pointer-events-none absolute inset-0 block h-full w-full"
      />
      <canvas
        ref={draftCanvasRef}
        className="pointer-events-none absolute inset-0 block h-full w-full"
      />
      {/*
        The brush's cursor is the brush: a ring of the stroke's screen radius,
        with a dot at the ground it paints.
      */}
      {tool === "brush" && pointer && !holdingSpace && !dragging && (
        <div
          aria-hidden
          className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border border-white shadow-[0_0_0_1px_rgba(0,0,0,0.65)]"
          style={{
            left: pointer.x,
            top: pointer.y,
            width: BRUSH_RADIUS * 2,
            height: BRUSH_RADIUS * 2,
          }}
        >
          <span className="absolute top-1/2 left-1/2 size-0.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white shadow-[0_0_0_1px_rgba(0,0,0,0.65)]" />
        </div>
      )}
      {error ? (
        <p className="absolute inset-0 flex items-center justify-center px-6 text-center text-label text-destructive-quiet">
          {error}
        </p>
      ) : (
        !image && (
          <p className="absolute inset-0 flex items-center justify-center text-label text-muted-foreground">
            Reading the frame…
          </p>
        )
      )}
    </div>
  )
}
