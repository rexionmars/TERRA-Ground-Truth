import { useCallback, useEffect, useRef, useState } from "react"
import type { Frame, Site, VideoLists, VideoRow } from "@/lib/types"
import type { FrameFormState } from "@/components/FrameForm"
import { api, errorText } from "@/lib/api"
import type { Rect } from "@/lib/blurRegions"
import type { Point, Size } from "@/lib/viewport"
import { TAXONOMY, taxonomyClass, type TaxonomyGroup } from "@/lib/taxonomy"
import {
  appendStroke,
  hitShape,
  maskAt,
  removeInstance,
  setInstanceClass,
  type AnnotationSet,
  type BoxShape,
  type Instance,
  type InstanceShape,
} from "@/lib/annotations"
import {
  beginHistory,
  canRedoHistory,
  canUndoHistory,
  recordHistory,
  redoHistory,
  undoHistory,
  type History,
} from "@/lib/history"
import { CaretLeft, Minus, Plus } from "@/components/icons"
import { Button, IconButton, PanelHeader, inputClass } from "@/components/ui"
import {
  ImageCanvas,
  type ImageCanvasHandle,
} from "@/components/segmentation/ImageCanvas"
import { ToolRail, type Tool } from "@/components/segmentation/ToolRail"
import { TaxonomyPanel } from "@/components/segmentation/TaxonomyPanel"
import { FrameInfo } from "@/components/segmentation/FrameInfo"

/**
 * What the workspace keeps of a frame while its form is shown again. The
 * marks, the history that steps through them and the next id belong to the
 * frame, not to the mounted workspace, so Back to frame does not discard them.
 */
export interface WorkspaceSnapshot {
  history: History<Instance[]>
  nextId: number
  selectedId: number | null
  activeClass: string
  hidden: Set<string>
}

export function workspaceSnapshotFromAnnotations(
  annotations: AnnotationSet
): WorkspaceSnapshot {
  const instances = [...annotations.instances]
  return {
    history: beginHistory(instances),
    nextId: instances.reduce((next, instance) => Math.max(next, instance.id + 1), 1),
    selectedId: null,
    activeClass:
      instances.length > 0 ? instances[instances.length - 1].classKey : "mud",
    hidden: new Set(),
  }
}

/**
 * The frame with room to work on it: the image at any zoom with its instances
 * over it, the classes of the field sheet beside it, and what the form already
 * knows about the frame. The form carries the marks into the saved answer.
 *
 * The header holds undo and redo and the way back to the frame's form. A new
 * frame's image may be blurred here before it is saved; a saved frame's image
 * cannot change.
 */
export function FrameWorkspace({
  src,
  frame,
  form,
  lists,
  videos,
  sites,
  initialTool,
  initial,
  onBack,
  onImageChanged,
  onNotice,
}: {
  src: string
  frame: Frame | null
  form: FrameFormState
  lists: VideoLists
  videos: VideoRow[]
  sites: Site[]
  /** the tool the workspace opens with, when the form asks for one */
  initialTool?: Tool
  /** what the page kept of this frame when the workspace was last open */
  initial?: WorkspaceSnapshot
  onBack: (snapshot: WorkspaceSnapshot) => void
  /** the blurred frame's cache path and the picture to show in its place */
  onImageChanged: (path: string, src: string) => void
  onNotice: (text: string) => void
}) {
  const canvasRef = useRef<ImageCanvasHandle>(null)
  const nextId = useRef(initial?.nextId ?? 1)
  const canBlur = frame === null
  const [tool, setTool] = useState<Tool>(() =>
    initialTool === "blur" && !canBlur ? "select" : (initialTool ?? "select")
  )
  const [activeClass, setActiveClass] = useState(() => initial?.activeClass ?? "mud")
  const [hidden, setHidden] = useState<Set<string>>(
    () => new Set(initial?.hidden ?? [])
  )
  const [scale, setScale] = useState(1)
  const [cursor, setCursor] = useState<Point | null>(null)
  const [imageSize, setImageSize] = useState<Size | null>(null)
  const [history, setHistory] = useState(
    () => initial?.history ?? beginHistory<Instance[]>([])
  )
  const [selectedId, setSelectedId] = useState<number | null>(
    () => initial?.selectedId ?? null
  )
  const [blurRegions, setBlurRegions] = useState<Rect[]>([])
  const [blurBusy, setBlurBusy] = useState(false)
  const [blurError, setBlurError] = useState("")
  /** The image being loaded is the one Apply just wrote. */
  const blurAppliedRef = useRef(false)

  const instances = history.present
  const selected = instances.find((instance) => instance.id === selectedId) ?? null
  const active = taxonomyClass(activeClass)

  const detail = frame
    ? `Frame ${frame.id} · ${form.offsetText || "time not set"} · ${frame.site_label}`
    : "New frame"

  /** Hands the frame's marks back to the page so Back to frame keeps them. */
  const leave = useCallback(() => {
    onBack({
      history,
      nextId: nextId.current,
      selectedId,
      activeClass,
      hidden: new Set(hidden),
    })
  }, [onBack, history, selectedId, activeClass, hidden])

  const mutate = useCallback((next: (list: Instance[]) => Instance[]) => {
    setHistory((h) => recordHistory(h, next(h.present)))
  }, [])

  /** A class is shown again when it is chosen, so the next mark can be seen. */
  const showClass = useCallback((key: string) => {
    setHidden((list) => {
      if (!list.has(key)) return list
      const next = new Set(list)
      next.delete(key)
      return next
    })
  }, [])

  /** A class is chosen for the next mark. */
  const activate = useCallback(
    (key: string) => {
      setActiveClass(key)
      showClass(key)
    },
    [showClass]
  )

  const select = useCallback(
    (id: number | null) => {
      setSelectedId(id)
      if (id === null) return
      const instance = instances.find((i) => i.id === id)
      if (instance) activate(instance.classKey)
    },
    [instances, activate]
  )

  const add = useCallback(
    (shape: InstanceShape) => {
      const id = nextId.current
      nextId.current += 1
      setHistory((h) =>
        recordHistory(h, [...h.present, { id, classKey: activeClass, shape }])
      )
      setSelectedId(id)
      showClass(activeClass)
    },
    [activeClass, showClass]
  )

  const onPolygon = useCallback(
    (points: Point[]) => add({ kind: "polygon", points }),
    [add]
  )
  const onBox = useCallback((box: BoxShape) => add(box), [add])

  /*
    A brush stroke joins the selected mask when it carries the active class;
    another class starts a mask of its own. An eraser removes from the selected
    mask while the pointer is on it, or from the topmost mask under the pointer;
    it never removes geometry, which Delete does.
  */
  const paint = useCallback(
    (points: Point[], radius: number, erase: boolean) => {
      const stroke = { points, radius, erase }
      const selectedMask = selected?.shape.kind === "mask" ? selected : null
      const target = erase
        ? selectedMask && hitShape(selectedMask.shape, points[0])
          ? selectedMask
          : maskAt(instances, points[0], hidden)
        : selectedMask?.classKey === activeClass
          ? selectedMask
          : null
      if (target) {
        mutate((list) => appendStroke(list, target.id, stroke))
        setSelectedId(target.id)
        activate(target.classKey)
        return
      }
      if (erase) return
      const id = nextId.current
      nextId.current += 1
      setHistory((h) =>
        recordHistory(h, [
          ...h.present,
          {
            id,
            classKey: activeClass,
            shape: { kind: "mask", strokes: [stroke] },
          },
        ])
      )
      setSelectedId(id)
      showClass(activeClass)
    },
    [selected, instances, hidden, activeClass, mutate, activate, showClass]
  )

  const reclassify = (classKey: string) => {
    if (!selected) return
    mutate((list) => setInstanceClass(list, selected.id, classKey))
    activate(classKey)
  }

  const deleteSelected = useCallback(() => {
    if (!selected) return
    mutate((list) => removeInstance(list, selected.id))
    setSelectedId(null)
  }, [selected, mutate])

  const undo = useCallback(() => setHistory((h) => undoHistory(h)), [])
  const redo = useCallback(() => setHistory((h) => redoHistory(h)), [])

  const chooseTool = useCallback(
    (next: Tool) => {
      if (next === tool) return
      if (next === "blur" && !canBlur) return
      // Pending regions hold the other tools until Apply or Cancel says which
      // way the image goes.
      if (tool === "blur" && blurRegions.length > 0) return
      if (tool === "blur") setBlurError("")
      setTool(next)
    },
    [tool, canBlur, blurRegions.length]
  )

  const addBlurRegion = useCallback((region: Rect) => {
    setBlurRegions((list) => [...list, region])
    setBlurError("")
  }, [])

  const undoLastBlur = useCallback(() => {
    if (blurBusy) return
    setBlurRegions((list) => list.slice(0, -1))
    setBlurError("")
  }, [blurBusy])

  const cancelBlur = useCallback(() => {
    if (blurBusy) return
    setBlurRegions([])
    setBlurError("")
    setTool("select")
  }, [blurBusy])

  /*
    The new picture is decodable before the old one is replaced, since it is a
    data URL made here. The pending regions stay drawn until it arrives, so the
    face is never shown again on the way; then they are the picture itself.
  */
  const onImageLoad = useCallback(() => {
    if (!blurAppliedRef.current) return
    blurAppliedRef.current = false
    setBlurRegions([])
  }, [])

  /*
    Apply writes the frame with every pending region pixelated into a PNG. Go
    keeps it in the cache and hands back its path; that path becomes the form's
    image, so the picture chosen first never enters the project. The tool
    leaves after this, and the confirmation box stays the annotator's to tick.
  */
  const applyBlur = async () => {
    if (blurBusy || blurRegions.length === 0) return
    const png = canvasRef.current?.blurPNG()
    if (!png) {
      setBlurError("The frame is not ready to blur.")
      return
    }
    setBlurBusy(true)
    setBlurError("")
    try {
      const path = await api.saveBlurredImage(png)
      blurAppliedRef.current = true
      onImageChanged(path, png)
      setTool("select")
      onNotice(
        "The blurred frame replaces the one chosen. Tick the box in the form once every face and plate is covered."
      )
    } catch (e) {
      setBlurError(errorText(e))
    } finally {
      setBlurBusy(false)
    }
  }

  // An undo or a hidden class can take the selected instance off the canvas.
  useEffect(() => {
    if (selectedId === null) return
    const instance = instances.find((i) => i.id === selectedId)
    if (!instance || hidden.has(instance.classKey)) setSelectedId(null)
  }, [instances, selectedId, hidden])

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const inField =
        e.target instanceof HTMLElement &&
        e.target.closest("input, textarea, select, [contenteditable='true']") !== null
      if (inField) return

      const mod = e.metaKey || e.ctrlKey
      if (mod && !e.altKey && e.key.toLowerCase() === "z") {
        e.preventDefault()
        if (tool === "blur") {
          if (!e.shiftKey) undoLastBlur()
          return
        }
        if (e.shiftKey) redo()
        else undo()
        return
      }
      if (mod && !e.altKey && e.key.toLowerCase() === "y") {
        e.preventDefault()
        if (tool !== "blur") redo()
        return
      }
      if (mod || e.altKey) return

      switch (e.key.toLowerCase()) {
        case "v":
          chooseTool("select")
          break
        case "h":
          chooseTool("pan")
          break
        case "p":
          chooseTool("polygon")
          break
        case "b":
          chooseTool("brush")
          break
        case "e":
          chooseTool("eraser")
          break
        case "r":
          chooseTool("box")
          break
        case "z":
          chooseTool("zoom")
          break
        case "f":
          if (canBlur) chooseTool("blur")
          break
        case "enter":
          if (canvasRef.current?.finishDraft()) e.preventDefault()
          break
        case "escape":
          if (canvasRef.current?.cancelDraft()) break
          if (tool === "blur") cancelBlur()
          else leave()
          break
        case "delete":
        case "backspace":
          if (tool === "blur") break
          if (selected) {
            e.preventDefault()
            deleteSelected()
          }
          break
      }
    }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [
    leave,
    undo,
    redo,
    deleteSelected,
    selected,
    chooseTool,
    canBlur,
    tool,
    cancelBlur,
    undoLastBlur,
  ])

  return (
    <div className="flex min-h-0 flex-1 flex-col bg-panel">
      <PanelHeader title="Image workspace" detail={detail}>
        <Button
          size="dense"
          onClick={undo}
          disabled={tool === "blur" || !canUndoHistory(history)}
          title={
            tool === "blur"
              ? "Apply or cancel the blur first"
              : "Undo the last mark or change (⌘Z)"
          }
        >
          Undo
        </Button>
        <Button
          size="dense"
          onClick={redo}
          disabled={tool === "blur" || !canRedoHistory(history)}
          title={
            tool === "blur"
              ? "Apply or cancel the blur first"
              : "Redo the last undone change (⇧⌘Z)"
          }
        >
          Redo
        </Button>
        <Button
          size="dense"
          onClick={leave}
          disabled={blurBusy}
          title={
            blurBusy
              ? "The blurred frame is being written"
              : "Back to the frame form (Esc)"
          }
        >
          <CaretLeft className="size-3.5" />
          Back to frame
        </Button>
      </PanelHeader>

      <div className="flex min-h-0 flex-1">
        <ToolRail
          tool={tool}
          onSelect={chooseTool}
          allowBlur={canBlur}
          locked={tool === "blur" && blurRegions.length > 0}
        />

        <div className="relative min-w-0 flex-1 bg-sunk">
          <ImageCanvas
            ref={canvasRef}
            src={src}
            tool={tool}
            instances={instances}
            selectedId={selectedId}
            hidden={hidden}
            activeColor={active?.color ?? "#d4d4d8"}
            blurRegions={blurRegions}
            onSelect={select}
            onPolygon={onPolygon}
            onBox={onBox}
            onStroke={paint}
            onBlurRegion={addBlurRegion}
            onScale={setScale}
            onCursor={setCursor}
            onSize={setImageSize}
            onImageLoad={onImageLoad}
          />

          {tool === "blur" && (
            <div className="absolute inset-x-3 top-3 z-10 flex flex-wrap items-start gap-2 rounded-sm border border-border bg-panel/95 px-3 py-2 shadow">
              <div className="min-w-0 flex-1">
                <p className="text-label text-foreground">Blur faces and plates</p>
                <p className="text-meta text-muted-foreground">
                  {blurRegions.length === 0
                    ? "Drag a rectangle over each face and each plate. Nothing is written until you apply."
                    : `${blurRegions.length} ${
                        blurRegions.length === 1 ? "rectangle" : "rectangles"
                      } pending. Apply writes the blurred frame; Cancel discards them.`}
                </p>
                {blurError && (
                  <p className="text-meta break-words text-destructive-quiet">
                    {blurError}
                  </p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <Button
                  size="dense"
                  onClick={undoLastBlur}
                  disabled={blurRegions.length === 0 || blurBusy}
                >
                  Undo last
                </Button>
                <Button size="dense" onClick={cancelBlur} disabled={blurBusy}>
                  Cancel
                </Button>
                <Button
                  size="dense"
                  tone="primary"
                  onClick={() => void applyBlur()}
                  disabled={blurRegions.length === 0 || blurBusy}
                >
                  {blurBusy ? "Applying…" : "Apply blur"}
                </Button>
              </div>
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

        <aside className="flex w-[340px] shrink-0 flex-col border-l border-border bg-panel">
          <section className="shrink-0 border-b border-border px-3 py-3">
            <div className="mb-2 flex items-baseline gap-2">
              <span className="eyebrow flex-1">Instance</span>
              <span className="telemetry text-meta text-muted-foreground">
                {instances.length} {instances.length === 1 ? "instance" : "instances"}
              </span>
            </div>
            {selected ? (
              <div className="flex flex-col gap-2">
                <div className="flex items-baseline gap-2">
                  <span className="telemetry rounded-sm border border-border px-1.5 py-0.5 text-meta text-foreground">
                    #{selected.id}
                  </span>
                  <span className="text-meta text-muted-foreground">
                    {shapeLabel(selected)}
                  </span>
                </div>
                <label className="flex flex-col gap-1">
                  <span className="text-label text-muted-foreground">Class</span>
                  <select
                    className={inputClass}
                    value={selected.classKey}
                    onChange={(e) => reclassify(e.target.value)}
                  >
                    {TAXONOMY.map((group) => (
                      <optgroup key={group.key} label={group.label}>
                        {group.classes.map((c) => (
                          <option key={c.key} value={c.key}>
                            {c.label}
                          </option>
                        ))}
                      </optgroup>
                    ))}
                  </select>
                </label>
                <div className="flex gap-1">
                  <Button
                    size="dense"
                    onClick={deleteSelected}
                    title="Delete the selected instance (Delete)"
                  >
                    Delete
                  </Button>
                  <Button size="dense" onClick={() => setSelectedId(null)}>
                    Deselect
                  </Button>
                </div>
              </div>
            ) : (
              <p className="text-label text-muted-foreground">
                No instance selected. Draw a polygon or a box, or paint a mask with the
                brush; the class chosen below names it.
              </p>
            )}
          </section>
          <div className="panel-scroll min-h-0 flex-1 overflow-y-auto">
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
              onActiveClass={activate}
              hidden={hidden}
              onToggleClass={toggleClass}
              onToggleGroup={toggleGroup}
              onShowAll={() => setHidden(new Set())}
            />
          </div>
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
        <span aria-hidden>·</span>
        <span className="telemetry">
          {instances.length} {instances.length === 1 ? "instance" : "instances"}
          {selected ? ` · #${selected.id}` : ""}
        </span>
        <span className="ml-auto hidden min-w-0 truncate lg:inline">
          {TOOL_HELP[tool]}
        </span>
      </footer>
    </div>
  )
}

/** What the chosen tool does, beside the counters while there is room. */
const TOOL_HELP: Record<Tool, string> = {
  select: "Click an instance to select it · Delete removes it",
  pan: "Drag to move the frame · space drags with any tool",
  polygon:
    "Click to add points · click the first point or press Enter to close · Esc cancels",
  brush: "Drag to paint · a selected mask of the same class takes the stroke",
  eraser: "Drag over a mask to erase it · Delete removes geometry",
  box: "Drag a box around the object",
  zoom: "Click to zoom in · Option-click to zoom out",
  blur: "Drag over each face and plate · Apply blur writes the blurred frame",
}

function shapeLabel(instance: Instance): string {
  const shape = instance.shape
  if (shape.kind === "polygon")
    return `Polygon · ${shape.points.length} ${shape.points.length === 1 ? "point" : "points"}`
  if (shape.kind === "box") return "Bounding box"
  const strokes = shape.strokes.length
  return `Mask · ${strokes} ${strokes === 1 ? "stroke" : "strokes"}`
}
