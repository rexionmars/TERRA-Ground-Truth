import {
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
  type Ref,
} from "react"
import type { Tool } from "@/components/segmentation/ToolRail"
import { cn } from "@/components/ui"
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
}

/** How much one wheel notch or button press changes the zoom. */
const ZOOM_STEP = 1.5

/**
 * The frame, drawn at the current zoom over the container's sunken ground.
 * The pointer zooms at the wheel and pans with space, the middle button or
 * the pan tool; the image's own pixels are reported for the status bar.
 *
 * The canvas is sized in device pixels and drawn in CSS pixels, so the frame
 * stays sharp on a Retina screen; above 100 % the image is not smoothed, so a
 * pixel is a square of pixels.
 */
export function ImageCanvas({
  ref,
  src,
  tool,
  onScale,
  onCursor,
  onSize,
}: {
  ref?: Ref<ImageCanvasHandle>
  src: string
  tool: Tool
  onScale: (scale: number) => void
  onCursor: (point: Point | null) => void
  onSize: (size: Size) => void
}) {
  const hostRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imageRef = useRef<HTMLImageElement | null>(null)
  const viewportRef = useRef<Viewport | null>(null)
  const sizeRef = useRef<Size>({ width: 0, height: 0 })
  const dragRef = useRef<{ sx: number; sy: number; viewport: Viewport } | null>(null)
  const hoverRef = useRef(false)

  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [size, setSize] = useState<Size>({ width: 0, height: 0 })
  const [viewport, setViewport] = useState<Viewport | null>(null)
  const [holdingSpace, setHoldingSpace] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    sizeRef.current = size
    viewportRef.current = viewport
  }, [size, viewport])

  useEffect(() => {
    setError("")
    setImage(null)
    imageRef.current = null
    setViewport(null)
    const img = new Image()
    img.onload = () => {
      imageRef.current = img
      setImage(img)
      onSize({ width: img.naturalWidth, height: img.naturalHeight })
    }
    img.onerror = () => setError("The frame image could not be read.")
    img.src = src
    return () => {
      img.onload = null
      img.onerror = null
    }
  }, [src, onSize])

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
  }, [image, viewport, size])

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

  useImperativeHandle(ref, () => ({
    zoomBy: zoomCentre,
    fit,
    actualSize: actual,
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

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    const v = viewportRef.current
    if (!v) return
    e.currentTarget.focus()
    const { x, y } = at(e)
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
    }
  }

  const onPointerMove = (e: PointerEvent<HTMLDivElement>) => {
    const v = viewportRef.current
    if (!v) return
    const { x, y } = at(e)
    reportCursor(x, y, v)
    const drag = dragRef.current
    if (!drag) return
    const next = panBy(drag.viewport, x - drag.sx, y - drag.sy)
    setViewport(clampPan(next, imageSize(), sizeRef.current))
  }

  const endDrag = (e: PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current) return
    dragRef.current = null
    setDragging(false)
    if (e.currentTarget.hasPointerCapture(e.pointerId))
      e.currentTarget.releasePointerCapture(e.pointerId)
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
      onPointerUp={endDrag}
      onPointerCancel={endDrag}
      onPointerEnter={() => {
        hoverRef.current = true
      }}
      onPointerLeave={() => {
        hoverRef.current = false
        onCursor(null)
      }}
      onKeyDown={onKeyDown}
    >
      <canvas ref={canvasRef} className="absolute inset-0 block h-full w-full" />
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
