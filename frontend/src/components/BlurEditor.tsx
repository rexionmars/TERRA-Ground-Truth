import { useEffect, useRef, useState, type PointerEvent } from "react"
import { reducedSize, rectFromDrag, toImage, type Rect } from "@/lib/blurRegions"
import { Button, Dialog } from "@/components/ui"

/** Draws a region of `source` down to a few samples and back up, in place. */
function blurRegion(ctx: CanvasRenderingContext2D, source: HTMLCanvasElement, r: Rect) {
  const size = reducedSize(r.w, r.h)
  const small = document.createElement("canvas")
  small.width = size.w
  small.height = size.h
  const s = small.getContext("2d")
  if (!s) return
  s.imageSmoothingEnabled = true
  s.imageSmoothingQuality = "high"
  s.drawImage(source, r.x, r.y, r.w, r.h, 0, 0, size.w, size.h)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = "high"
  ctx.drawImage(small, 0, 0, size.w, size.h, r.x, r.y, r.w, r.h)
}

/**
 * The mask: the frame at full size, where each rectangle dragged over a face
 * or a plate is blurred at once. Applying hands back the blurred picture as a
 * PNG; the picture it was made from is not changed and never stored.
 */
export function BlurEditor({
  src,
  onApply,
  onClose,
}: {
  /** the frame as the page shows it, a data URL */
  src: string
  onApply: (pngDataURL: string) => Promise<void>
  onClose: () => void
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const [image, setImage] = useState<HTMLImageElement | null>(null)
  const [regions, setRegions] = useState<Rect[]>([])
  const [drag, setDrag] = useState<{
    ax: number
    ay: number
    bx: number
    by: number
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    const img = new Image()
    img.onload = () => setImage(img)
    img.onerror = () => setError("The frame could not be read for the mask.")
    img.src = src
  }, [src])

  // The frame, then every region blurred over it in the order drawn.
  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas || !image) return
    canvas.width = image.naturalWidth
    canvas.height = image.naturalHeight
    const ctx = canvas.getContext("2d")
    if (!ctx) return
    ctx.drawImage(image, 0, 0)
    for (const r of regions) blurRegion(ctx, canvas, r)
  }, [image, regions])

  /** The pointer's position over the canvas, in screen pixels. */
  const at = (e: PointerEvent<HTMLCanvasElement>) => {
    const box = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - box.left, y: e.clientY - box.top, box }
  }

  const finish = (e: PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current
    if (!drag || !canvas) return
    const { x, y, box } = at(e)
    setDrag(null)
    const r = rectFromDrag(drag.ax, drag.ay, x, y, box.width, box.height)
    if (!r) return
    const scale = canvas.width / box.width
    setRegions((list) => [...list, toImage(r, scale, canvas.width, canvas.height)])
  }

  const apply = async () => {
    const canvas = canvasRef.current
    if (!canvas) return
    setBusy(true)
    try {
      await onApply(canvas.toDataURL("image/png"))
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setBusy(false)
    }
  }

  const box =
    drag &&
    rectFromDrag(drag.ax, drag.ay, drag.bx, drag.by, Number.MAX_VALUE, Number.MAX_VALUE)

  return (
    <Dialog
      eyebrow="Frame"
      title="Blur faces and plates"
      onClose={onClose}
      wide
      footer={
        <>
          <span className="mr-auto self-center text-label text-muted-foreground">
            {regions.length === 0
              ? "No region blurred yet."
              : `${regions.length} ${regions.length === 1 ? "region" : "regions"} blurred.`}
          </span>
          <Button
            disabled={regions.length === 0 || busy}
            onClick={() => setRegions((list) => list.slice(0, -1))}
          >
            Undo last
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button
            tone="primary"
            size="commit"
            disabled={regions.length === 0 || busy || !image}
            onClick={() => void apply()}
          >
            Use the blurred frame
          </Button>
        </>
      }
    >
      <p className="mb-3 text-label text-muted-foreground">
        Drag a rectangle over each face and each plate; it is blurred as soon as it is
        drawn. Only the blurred frame is kept: the file it was made from is not changed
        and does not enter the project.
      </p>
      {error && <p className="mb-2 text-label text-destructive-quiet">{error}</p>}
      <div className="flex justify-center rounded-sm bg-sunk p-2">
        <div className="relative">
          <canvas
            ref={canvasRef}
            className="block max-h-[62vh] max-w-full cursor-crosshair touch-none"
            onPointerDown={(e) => {
              e.currentTarget.setPointerCapture(e.pointerId)
              const { x, y } = at(e)
              setDrag({ ax: x, ay: y, bx: x, by: y })
            }}
            onPointerMove={(e) => {
              if (!drag) return
              const { x, y } = at(e)
              setDrag({ ...drag, bx: x, by: y })
            }}
            onPointerUp={finish}
            onPointerCancel={() => setDrag(null)}
          />
          {box && (
            <div
              className="pointer-events-none absolute border-2 border-primary bg-primary/15"
              style={{ left: box.x, top: box.y, width: box.w, height: box.h }}
            />
          )}
        </div>
      </div>
    </Dialog>
  )
}
