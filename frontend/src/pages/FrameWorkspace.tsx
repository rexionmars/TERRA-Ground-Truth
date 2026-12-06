import { useCallback, useEffect, useRef, useState } from "react"
import type { Frame, Site, VideoLists, VideoRow } from "@/lib/types"
import type { FrameFormState } from "@/components/FrameForm"
import type { Point, Size } from "@/lib/viewport"
import { taxonomyClass, type TaxonomyGroup } from "@/lib/taxonomy"
import { CaretLeft, Info, Minus, Plus } from "@/components/icons"
import { Button, IconButton, PanelHeader } from "@/components/ui"
import {
  ImageCanvas,
  type ImageCanvasHandle,
} from "@/components/segmentation/ImageCanvas"
import { ToolRail, isDrawingTool, type Tool } from "@/components/segmentation/ToolRail"
import { TaxonomyPanel } from "@/components/segmentation/TaxonomyPanel"
import { FrameInfo } from "@/components/segmentation/FrameInfo"

/**
 * The frame with room to work on it: the image at any zoom, the classes of the
 * field sheet beside it, and what the form already knows about the frame. The
 * drawing tools arrive in the next step; until then the image is inspected,
 * zoomed and panned, and every mark is still the form's to save.
 *
 * The header holds the way back to the frame's form.
 */
export function FrameWorkspace({
  src,
  frame,
  form,
  lists,
  videos,
  sites,
  onBack,
}: {
  src: string
  frame: Frame | null
  form: FrameFormState
  lists: VideoLists
  videos: VideoRow[]
  sites: Site[]
  onBack: () => void
}) {
  const canvasRef = useRef<ImageCanvasHandle>(null)
  const [tool, setTool] = useState<Tool>("select")
  const [activeClass, setActiveClass] = useState("mud")
  const [hidden, setHidden] = useState<Set<string>>(new Set())
  const [scale, setScale] = useState(1)
  const [cursor, setCursor] = useState<Point | null>(null)
  const [imageSize, setImageSize] = useState<Size | null>(null)

  const detail = frame
    ? `Frame ${frame.id} · ${form.offsetText || "time not set"} · ${frame.site_label}`
    : "New frame"

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.metaKey || e.ctrlKey || e.altKey) return
      const inField =
        e.target instanceof HTMLElement &&
        e.target.closest("input, textarea, select, [contenteditable='true']") !== null
      if (inField) return
      switch (e.key.toLowerCase()) {
        case "v":
          setTool("select")
          break
        case "h":
          setTool("pan")
          break
        case "p":
          setTool("polygon")
          break
        case "b":
          setTool("brush")
          break
        case "e":
          setTool("eraser")
          break
        case "r":
          setTool("box")
          break
        case "z":
          setTool("zoom")
          break
        case "escape":
          onBack()
          break
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [onBack])

  const toggleClass = useCallback((key: string) => {
    setHidden((list) => {
      const next = new Set(list)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })
  }, [])

  const toggleGroup = useCallback((group: TaxonomyGroup) => {
    setHidden((list) => {
      const next = new Set(list)
      const shown = group.classes.every((c) => !next.has(c.key))
      for (const c of group.classes) {
        if (shown) next.add(c.key)
        else next.delete(c.key)
      }
      return next
    })
  }, [])

  const active = taxonomyClass(activeClass)

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-panel">
      <PanelHeader title="Image workspace" detail={detail}>
        <Button size="dense" disabled title="Undo comes with the drawing tools">
          Undo
        </Button>
        <Button size="dense" disabled title="Redo comes with the drawing tools">
          Redo
        </Button>
        <Button size="dense" onClick={onBack} title="Back to the frame form (Esc)">
          <CaretLeft className="size-3.5" />
          Back to frame
        </Button>
      </PanelHeader>

      <div className="flex min-h-0 flex-1">
        <ToolRail tool={tool} onSelect={setTool} />

        <div className="relative min-w-0 flex-1 bg-sunk">
          <ImageCanvas
            ref={canvasRef}
            src={src}
            tool={tool}
            onScale={setScale}
            onCursor={setCursor}
            onSize={setImageSize}
          />

          {isDrawingTool(tool) && (
            <div className="pointer-events-none absolute top-3 left-3 flex max-w-[22rem] items-start gap-2 rounded-sm border border-border bg-panel/95 px-2.5 py-1.5 text-meta text-muted-foreground">
              <Info className="mt-px size-3.5 shrink-0" />
              <span>
                The drawing tools come in the next step. For now the frame can be
                inspected, zoomed and panned.
              </span>
            </div>
          )}

          <div className="absolute bottom-3 left-3 flex items-center gap-1 rounded-sm border border-border bg-panel/95 p-1">
            <IconButton
              label={"Zoom out (\u2212)"}
              title={"Zoom out (\u2212)"}
              onClick={() => canvasRef.current?.zoomBy(1 / 1.5)}
            >
              <Minus className="size-3.5" />
            </IconButton>
            <span className="telemetry w-10 text-center text-meta text-muted-foreground">
              {Math.round(scale * 100)}%
            </span>
            <IconButton
              label="Zoom in (+)"
              title="Zoom in (+)"
              onClick={() => canvasRef.current?.zoomBy(1.5)}
            >
              <Plus className="size-3.5" />
            </IconButton>
            <span aria-hidden className="mx-1 h-4 w-px bg-border" />
            <Button
              size="dense"
              onClick={() => canvasRef.current?.fit()}
              title="Fit the frame in the window (0)"
            >
              Fit
            </Button>
            <Button
              size="dense"
              onClick={() => canvasRef.current?.actualSize()}
              title="One image pixel per screen pixel (1)"
            >
              100%
            </Button>
          </div>
        </div>

        <aside className="panel-scroll flex w-[340px] shrink-0 flex-col overflow-y-auto border-l border-border bg-panel">
          <FrameInfo
            frame={frame}
            form={form}
            lists={lists}
            videos={videos}
            sites={sites}
            imageSize={imageSize}
          />
          <TaxonomyPanel
            activeClass={activeClass}
            onActiveClass={setActiveClass}
            hidden={hidden}
            onToggleClass={toggleClass}
            onToggleGroup={toggleGroup}
            onShowAll={() => setHidden(new Set())}
          />
          <section className="border-t border-border px-3 py-3">
            <p className="eyebrow mb-1">Instance</p>
            <p className="text-label text-muted-foreground">
              No instance selected. A region or a box will be listed here once the
              drawing tools arrive.
            </p>
          </section>
        </aside>
      </div>

      <footer className="flex h-8 shrink-0 items-center gap-3 border-t border-border bg-panel px-3 text-meta text-muted-foreground">
        <span className="telemetry">
          x {cursor ? Math.round(cursor.x) : "—"} y{" "}
          {cursor ? Math.round(cursor.y) : "—"}
        </span>
        <span aria-hidden>·</span>
        <span className="telemetry">zoom {Math.round(scale * 100)}%</span>
        <span aria-hidden>·</span>
        <span className="telemetry">
          {imageSize ? `${imageSize.width}×${imageSize.height}` : "—"}
        </span>
        <span aria-hidden>·</span>
        <span>
          class <span className="text-foreground">{active?.label ?? "—"}</span>
        </span>
        <span className="ml-auto hidden lg:inline">
          Wheel zooms · space drags · 0 fits · 1 is 100%
        </span>
      </footer>
    </div>
  )
}
