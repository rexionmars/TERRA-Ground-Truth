import { useEffect, useRef, useState, type SyntheticEvent } from "react"
import { drawAnnotations } from "@/components/segmentation/drawAnnotations"
import { ImageSquare } from "@/components/icons"
import type { Instance } from "@/lib/annotations"
import { fitViewport, type Size } from "@/lib/viewport"

const PREVIEW_MAX_HEIGHT = 360
const NO_SELECTION = null

export function FrameAnnotationPreview({
  src,
  instances,
  hidden,
  onOpen,
}: {
  src: string
  instances: Instance[]
  hidden: ReadonlySet<string>
  onOpen: () => void
}) {
  const hostRef = useRef<HTMLButtonElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const scratchRef = useRef<HTMLCanvasElement | null>(null)
  const [hostWidth, setHostWidth] = useState(0)
  const [loadedImage, setLoadedImage] = useState<{
    src: string
    size: Size
  } | null>(null)
  const imageSize = loadedImage?.src === src ? loadedImage.size : null
  const width =
    imageSize && hostWidth > 0
      ? Math.min(hostWidth, (PREVIEW_MAX_HEIGHT * imageSize.width) / imageSize.height)
      : 0
  const height =
    imageSize && imageSize.width > 0 ? (width * imageSize.height) / imageSize.width : 0

  const onImageLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const image = event.currentTarget
    if (image.naturalWidth <= 0 || image.naturalHeight <= 0) return
    setLoadedImage({
      src,
      size: { width: image.naturalWidth, height: image.naturalHeight },
    })
  }

  useEffect(() => {
    const host = hostRef.current
    if (!host) return
    const observer = new ResizeObserver(([entry]) => {
      setHostWidth(entry.contentRect.width)
    })
    observer.observe(host)
    return () => observer.disconnect()
  }, [])

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    if (!imageSize || width <= 0 || height <= 0) {
      canvas.getContext("2d")?.clearRect(0, 0, canvas.width, canvas.height)
      return
    }

    const dpr = window.devicePixelRatio || 1
    canvas.width = Math.max(1, Math.round(width * dpr))
    canvas.height = Math.max(1, Math.round(height * dpr))
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    const size = { width, height }
    const scratch =
      scratchRef.current ?? (scratchRef.current = document.createElement("canvas"))
    drawAnnotations(ctx, scratch, {
      view: fitViewport(imageSize, size),
      size,
      instances,
      selectedId: NO_SELECTION,
      hidden,
      draft: null,
      hover: null,
      activeColor: "#d4d4d8",
    })
  }, [height, hidden, imageSize, instances, width])

  return (
    <button
      ref={hostRef}
      type="button"
      onClick={onOpen}
      title="Open the image workspace"
      aria-label="Open the image workspace"
      className="group relative flex min-h-48 w-full cursor-zoom-in items-center justify-center focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
    >
      {imageSize && width > 0 ? (
        <span className="relative block shrink-0" style={{ width, height }}>
          <img
            src={src}
            alt="The frame"
            className="absolute inset-0 size-full object-contain"
            onLoad={onImageLoad}
          />
          <canvas
            ref={canvasRef}
            aria-hidden
            className="pointer-events-none absolute inset-0 size-full"
          />
        </span>
      ) : (
        <img
          src={src}
          alt="The frame"
          className="max-h-[360px] w-full object-contain"
          onLoad={onImageLoad}
        />
      )}
      <span className="pointer-events-none absolute inset-0 flex items-start justify-end p-2 opacity-0 transition-opacity group-hover:bg-black/10 group-hover:opacity-100 group-focus-visible:opacity-100">
        <span className="rounded-sm border border-border bg-panel/95 p-1.5 text-foreground shadow">
          <ImageSquare className="size-3.5" />
        </span>
      </span>
    </button>
  )
}
