import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react"
import type { Frame, Site, VideoLists, VideoRow } from "@/lib/types"
import type { FrameFormState } from "@/components/FrameForm"
import { useAccount } from "@/components/AccountProvider"
import { api, errorText } from "@/lib/api"
import type { Rect } from "@/lib/blurRegions"
import type { Point, Size } from "@/lib/viewport"
import {
  isVehicleClassKey,
  TAXONOMY,
  taxonomyClass,
  type TaxonomyGroup,
} from "@/lib/taxonomy"
import {
  appendStroke,
  hitShape,
  maskAt,
  removeInstance,
  setInstanceClass,
  setInstanceVehicleAssessment,
  isTowAllowed,
  type AnnotationSet,
  type BoxShape,
  type Instance,
  type InstanceShape,
} from "@/lib/annotations"
import { toggleIntervention } from "@/lib/videoFrame"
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
import {
  Button,
  cn,
  FieldLabel,
  IconButton,
  PanelHeader,
  inputClass,
} from "@/components/ui"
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
  annotationVersion: 1 | 2 | 3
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
    annotationVersion: annotations.version,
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
  kmZero,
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
  kmZero: number | null
  /** the tool the workspace opens with, when the form asks for one */
  initialTool?: Tool
  /** what the page kept of this frame when the workspace was last open */
  initial?: WorkspaceSnapshot
  onBack: (snapshot: WorkspaceSnapshot) => void
  /** the blurred frame's cache path and the picture to show in its place */
  onImageChanged: (path: string, src: string) => void
  onNotice: (text: string) => void
}) {
  const { user: accountUser } = useAccount()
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
  const [annotationVersion, setAnnotationVersion] = useState<1 | 2 | 3>(
    () => initial?.annotationVersion ?? 1
  )
  const [selectedId, setSelectedId] = useState<number | null>(
    () => initial?.selectedId ?? null
  )
  const [instanceMenu, setInstanceMenu] = useState<{
    id: number
    x: number
    y: number
  } | null>(null)
  const instanceMenuDrag = useRef<{
    pointerId: number
    pointerX: number
    pointerY: number
    menuX: number
    menuY: number
  } | null>(null)
  const [blurRegions, setBlurRegions] = useState<Rect[]>([])
  const [blurBusy, setBlurBusy] = useState(false)
  const [blurError, setBlurError] = useState("")
  /** The image being loaded is the one Apply just wrote. */
  const blurAppliedRef = useRef(false)

  const instances = history.present
  const selected = instances.find((instance) => instance.id === selectedId) ?? null
  const menuInstance = instanceMenu
    ? (instances.find((instance) => instance.id === instanceMenu.id) ?? null)
    : null
  const menuRecoverySource =
    menuInstance?.recoveryVehicleId === undefined
      ? null
      : (instances.find((instance) => instance.id === menuInstance.recoveryVehicleId) ??
        null)
  const menuRecoverySourceInvalid =
    !!menuInstance &&
    menuInstance.recoveryVehicleId !== undefined &&
    (!menuRecoverySource ||
      menuRecoverySource.id === menuInstance.id ||
      !isVehicleClassKey(menuRecoverySource.classKey) ||
      !isTowAllowed(menuRecoverySource.classKey, menuInstance.classKey))
  const menuRecoveryMissing =
    !!menuInstance &&
    isVehicleClassKey(menuInstance.classKey) &&
    menuInstance.vehicleStatus === "stuck" &&
    (menuInstance.interventions ?? []).length === 0 &&
    menuInstance.recoveryVehicleId === undefined
  const selectedRecoverySource =
    selected?.recoveryVehicleId === undefined
      ? null
      : (instances.find((instance) => instance.id === selected.recoveryVehicleId) ??
        null)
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
      annotationVersion:
        annotationVersion === 3 ||
        history.present.some((instance) => instance.recoveryVehicleId !== undefined)
          ? 3
          : annotationVersion === 2 ||
              history.present.some((instance) => isVehicleClassKey(instance.classKey))
            ? 2
            : 1,
    })
  }, [onBack, history, selectedId, activeClass, hidden, annotationVersion])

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
    setInstanceMenu(null)
  }, [selected, mutate])

  const openInstanceMenu = useCallback(
    (id: number, x: number, y: number) => {
      select(id)
      setInstanceMenu({ id, x, y })
    },
    [select]
  )

  const setVehicleStatus = (status: "stuck" | "passing") => {
    if (!selected || !instanceMenu || selected.id !== instanceMenu.id) return
    if (selected.vehicleStatus === status) return
    mutate((list) =>
      setInstanceVehicleAssessment(
        list,
        selected.id,
        status === "stuck"
          ? {
              vehicleStatus: status,
              difficulty: undefined,
              interventions: [],
              recoveryVehicleId: undefined,
            }
          : {
              vehicleStatus: status,
              difficulty: undefined,
              interventions: undefined,
              recoveryVehicleId: undefined,
            }
      )
    )
    setAnnotationVersion(3)
  }

  const setVehicleDifficulty = (difficulty: string) => {
    if (!selected || !instanceMenu || selected.id !== instanceMenu.id) return
    mutate((list) =>
      setInstanceVehicleAssessment(list, selected.id, {
        vehicleStatus: "passing",
        difficulty,
        interventions: undefined,
      })
    )
    setAnnotationVersion(3)
  }

  const toggleVehicleIntervention = (id: string) => {
    if (!selected || !instanceMenu || selected.id !== instanceMenu.id) return
    const interventions = toggleIntervention(selected.interventions ?? [], id)
    mutate((list) =>
      setInstanceVehicleAssessment(list, selected.id, {
        vehicleStatus: "stuck",
        difficulty: undefined,
        recoveryVehicleId:
          interventions.includes("none") || interventions.includes("cannot_tell")
            ? undefined
            : selected.recoveryVehicleId,
        interventions,
      })
    )
    setAnnotationVersion(3)
  }

  const setRecoveryVehicle = (value: string) => {
    if (!selected || !instanceMenu || selected.id !== instanceMenu.id) return
    const recoveryVehicleId = value === "" ? undefined : Number(value)
    const source = instances.find((instance) => instance.id === recoveryVehicleId)
    if (
      recoveryVehicleId !== undefined &&
      (!source ||
        !isVehicleClassKey(source.classKey) ||
        !isTowAllowed(source.classKey, selected.classKey))
    )
      return
    const interventions = (selected.interventions ?? []).filter(
      (id) => id !== "towed_by_vehicle" && id !== "towed_by_tractor"
    )
    mutate((list) =>
      setInstanceVehicleAssessment(list, selected.id, {
        vehicleStatus: "stuck",
        difficulty: undefined,
        recoveryVehicleId,
        interventions:
          recoveryVehicleId === undefined
            ? interventions
            : interventions.filter((id) => id !== "none" && id !== "cannot_tell"),
      })
    )
    setAnnotationVersion(3)
  }

  const startInstanceMenuDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (
      event.button !== 0 ||
      (event.target instanceof Element && event.target.closest("button"))
    )
      return
    if (!instanceMenu) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    instanceMenuDrag.current = {
      pointerId: event.pointerId,
      pointerX: event.clientX,
      pointerY: event.clientY,
      menuX: instanceMenu.x,
      menuY: instanceMenu.y,
    }
  }

  const moveInstanceMenu = (event: ReactPointerEvent<HTMLDivElement>) => {
    const drag = instanceMenuDrag.current
    if (!drag || drag.pointerId !== event.pointerId) return
    const x = drag.menuX + event.clientX - drag.pointerX
    const y = drag.menuY + event.clientY - drag.pointerY
    setInstanceMenu((menu) =>
      menu
        ? {
            ...menu,
            x: Math.max(8, Math.min(x, window.innerWidth - 352)),
            y: Math.max(8, Math.min(y, window.innerHeight - 560)),
          }
        : null
    )
  }

  const endInstanceMenuDrag = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (instanceMenuDrag.current?.pointerId !== event.pointerId) return
    instanceMenuDrag.current = null
    if (event.currentTarget.hasPointerCapture(event.pointerId))
      event.currentTarget.releasePointerCapture(event.pointerId)
  }

  const closeInstanceMenu = () => {
    instanceMenuDrag.current = null
    setInstanceMenu(null)
  }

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
      if (e.key === "Escape" && instanceMenu) {
        e.preventDefault()
        instanceMenuDrag.current = null
        setInstanceMenu(null)
        return
      }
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
    instanceMenu,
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
            onInstanceContextMenu={openInstanceMenu}
            onPolygon={onPolygon}
            onBox={onBox}
            onStroke={paint}
            onBlurRegion={addBlurRegion}
            onScale={setScale}
            onCursor={setCursor}
            onSize={setImageSize}
            onImageLoad={onImageLoad}
          />

          {instanceMenu && menuInstance && (
            <div className="fixed inset-0 z-40" onPointerDown={closeInstanceMenu}>
              <section
                role="dialog"
                aria-label={`${taxonomyClass(menuInstance.classKey)?.label ?? "Instance"} ${menuInstance.id} actions`}
                className="fixed z-50 flex max-h-[min(76vh,560px)] w-[min(21rem,calc(100vw-1rem))] flex-col overflow-hidden rounded-md border border-border bg-panel shadow-xl"
                style={{
                  left: Math.max(8, Math.min(instanceMenu.x, window.innerWidth - 352)),
                  top: Math.max(
                    8,
                    Math.min(
                      instanceMenu.y,
                      window.innerHeight -
                        (isVehicleClassKey(menuInstance.classKey) ? 560 : 160)
                    )
                  ),
                }}
                onPointerDown={(event) => event.stopPropagation()}
              >
                <div
                  className={cn(
                    "flex items-start gap-2 border-b border-border bg-sunk/70 px-3 py-2.5 select-none",
                    isVehicleClassKey(menuInstance.classKey) && "cursor-move"
                  )}
                  onPointerDown={
                    isVehicleClassKey(menuInstance.classKey)
                      ? startInstanceMenuDrag
                      : undefined
                  }
                  onPointerMove={
                    isVehicleClassKey(menuInstance.classKey)
                      ? moveInstanceMenu
                      : undefined
                  }
                  onPointerUp={
                    isVehicleClassKey(menuInstance.classKey)
                      ? endInstanceMenuDrag
                      : undefined
                  }
                  onPointerCancel={
                    isVehicleClassKey(menuInstance.classKey)
                      ? endInstanceMenuDrag
                      : undefined
                  }
                >
                  <span
                    className="mt-1 size-2.5 shrink-0 rounded-full"
                    style={{
                      backgroundColor:
                        taxonomyClass(menuInstance.classKey)?.color ?? "#d4d4d8",
                    }}
                  />
                  <div className="min-w-0 flex-1">
                    <p className="text-label font-semibold text-foreground">
                      {taxonomyClass(menuInstance.classKey)?.label ??
                        menuInstance.classKey}
                      {" · "}#{menuInstance.id}
                    </p>
                    <p className="text-meta text-muted-foreground">
                      {isVehicleClassKey(menuInstance.classKey)
                        ? "Drag to move · click outside to dismiss"
                        : "Click outside to dismiss"}
                    </p>
                  </div>
                  <Button size="dense" onClick={closeInstanceMenu}>
                    Done
                  </Button>
                </div>

                {isVehicleClassKey(menuInstance.classKey) && (
                  <div className="panel-scroll flex min-h-0 flex-col gap-3 overflow-y-auto p-3">
                    <label className="flex flex-col gap-1">
                      <FieldLabel
                        label="Outcome"
                        missing={
                          !menuInstance.vehicleStatus ||
                          (menuInstance.recoveryVehicleId !== undefined &&
                            menuInstance.vehicleStatus !== "stuck")
                        }
                      />
                      <select
                        className={inputClass}
                        value={menuInstance.vehicleStatus ?? ""}
                        onChange={(event) => {
                          if (
                            event.target.value === "stuck" ||
                            event.target.value === "passing"
                          )
                            setVehicleStatus(event.target.value)
                        }}
                      >
                        <option value="">Choose an outcome</option>
                        <option value="stuck">Stuck</option>
                        <option value="passing">Passing</option>
                      </select>
                    </label>

                    {menuInstance.vehicleStatus === "passing" && (
                      <label className="flex flex-col gap-1">
                        <FieldLabel
                          label="Difficulty getting through"
                          missing={!menuInstance.difficulty}
                        />
                        <select
                          className={inputClass}
                          value={menuInstance.difficulty ?? ""}
                          onChange={(event) => {
                            if (event.target.value)
                              setVehicleDifficulty(event.target.value)
                          }}
                        >
                          <option value="">Choose a difficulty</option>
                          {lists.difficulty.map((grade) => (
                            <option key={grade.id} value={grade.id}>
                              {grade.label}
                            </option>
                          ))}
                        </select>
                      </label>
                    )}

                    {menuInstance.vehicleStatus === "stuck" && (
                      <>
                        <FieldLabel
                          label="How was it freed?"
                          missing={menuRecoveryMissing}
                        />
                        <div className="flex flex-col gap-1.5">
                          <FieldLabel
                            label="Who pulled it?"
                            missing={menuRecoverySourceInvalid}
                          />
                          <select
                            className={inputClass}
                            value={menuInstance.recoveryVehicleId ?? ""}
                            onChange={(event) => setRecoveryVehicle(event.target.value)}
                          >
                            <option value="">No linked vehicle</option>
                            {instances
                              .filter(
                                (candidate) =>
                                  candidate.id !== menuInstance.id &&
                                  isVehicleClassKey(candidate.classKey)
                              )
                              .map((candidate) => {
                                const vehicleClass = taxonomyClass(candidate.classKey)
                                const allowed = isTowAllowed(
                                  candidate.classKey,
                                  menuInstance.classKey
                                )
                                return (
                                  <option
                                    key={candidate.id}
                                    value={candidate.id}
                                    disabled={!allowed}
                                  >
                                    {vehicleClass?.label ?? candidate.classKey} #
                                    {candidate.id}
                                    {!allowed ? " · incompatible" : ""}
                                  </option>
                                )
                              })}
                          </select>
                          {menuInstance.classKey === "loaded_truck" && (
                            <span className="text-meta text-muted-foreground">
                              An ATV cannot pull a loaded truck.
                            </span>
                          )}
                          {(menuInstance.interventions ?? []).some((id) =>
                            ["towed_by_vehicle", "towed_by_tractor"].includes(id)
                          ) &&
                            menuInstance.recoveryVehicleId === undefined && (
                              <span className="text-meta text-warning">
                                This older answer says “towed” without identifying the
                                vehicle.
                              </span>
                            )}
                        </div>

                        <fieldset className="flex flex-col gap-1.5">
                          <legend className="mb-1 text-label text-muted-foreground">
                            Other recovery methods · select all that apply
                          </legend>
                          {lists.interventions
                            .filter(
                              (intervention) =>
                                intervention.id !== "towed_by_vehicle" &&
                                intervention.id !== "towed_by_tractor"
                            )
                            .map((intervention) => {
                              const checked = (
                                menuInstance.interventions ?? []
                              ).includes(intervention.id)
                              return (
                                <label
                                  key={intervention.id}
                                  className="flex cursor-pointer items-center gap-2 rounded-sm border border-border px-2.5 py-2 text-label text-foreground hover:bg-hover"
                                >
                                  <input
                                    type="checkbox"
                                    checked={checked}
                                    onChange={() =>
                                      toggleVehicleIntervention(intervention.id)
                                    }
                                  />
                                  <span>{intervention.label}</span>
                                </label>
                              )
                            })}
                        </fieldset>
                      </>
                    )}
                  </div>
                )}
                <div className="flex shrink-0 justify-end gap-2 border-t border-border p-3">
                  <Button tone="danger" onClick={deleteSelected}>
                    Delete
                  </Button>
                  <Button
                    onClick={() => {
                      select(null)
                      closeInstanceMenu()
                    }}
                  >
                    Deselect
                  </Button>
                </div>
              </section>
            </div>
          )}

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
        </div>

        <aside className="flex w-[340px] shrink-0 flex-col border-l border-border bg-panel">
          <div className="panel-scroll min-h-0 flex-1 overflow-y-auto">
            <SceneOverview instances={instances} lists={lists} />
            <section className="shrink-0 border-b border-border px-3 py-3">
              <div className="mb-2 flex items-baseline gap-2">
                <span className="eyebrow flex-1">Instance</span>
                <span className="telemetry text-meta text-muted-foreground">
                  {instances.length} {instances.length === 1 ? "instance" : "instances"}
                </span>
              </div>
              <p className="mb-2 text-meta text-muted-foreground">
                Right-click an instance for actions. Vehicles also have outcome and
                recovery details.
              </p>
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
                  {selected.vehicleStatus && (
                    <p className="text-meta text-muted-foreground">
                      {selected.vehicleStatus === "stuck"
                        ? `Stuck · ${
                            selectedRecoverySource
                              ? `pulled by ${
                                  taxonomyClass(selectedRecoverySource.classKey)
                                    ?.label ?? selectedRecoverySource.classKey
                                } #${selectedRecoverySource.id}${
                                  (selected.interventions ?? []).length > 0
                                    ? ` · ${(selected.interventions ?? [])
                                        .map(
                                          (id) =>
                                            lists.interventions.find(
                                              (option) => option.id === id
                                            )?.label ?? id
                                        )
                                        .join(", ")}`
                                    : ""
                                }`
                              : (selected.interventions ?? [])
                                  .map(
                                    (id) =>
                                      lists.interventions.find(
                                        (option) => option.id === id
                                      )?.label ?? id
                                  )
                                  .join(", ") || "recovery not set"
                          }`
                        : `Passing · ${
                            lists.difficulty.find(
                              (grade) => grade.id === selected.difficulty
                            )?.label ?? "difficulty not set"
                          }`}
                    </p>
                  )}
                </div>
              ) : (
                <p className="text-meta text-muted-foreground">
                  Right-click a mark for actions. Draw a polygon, box, or brush mask
                  with the class chosen below.
                </p>
              )}
            </section>
            <FrameInfo
              frame={frame}
              accountUser={accountUser}
              form={form}
              lists={lists}
              videos={videos}
              sites={sites}
              imageSize={imageSize}
              kmZero={kmZero}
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

      <footer className="flex h-10 shrink-0 items-center gap-3 border-t border-border bg-panel px-3 text-meta text-muted-foreground">
        <span className="telemetry">
          x {cursor ? Math.round(cursor.x) : "—"} y{" "}
          {cursor ? Math.round(cursor.y) : "—"}
        </span>
        <span aria-hidden>·</span>
        <span className="telemetry">
          {imageSize ? `${imageSize.width}×${imageSize.height}` : "—"}
        </span>
        <span aria-hidden>·</span>
        <div className="flex items-center gap-0.5">
          <span className="text-meta text-muted-foreground">zoom</span>
          <IconButton
            label={"Zoom out (\u2212)"}
            title={"Zoom out (\u2212)"}
            onClick={() => canvasRef.current?.zoomBy(1 / 1.5)}
          >
            <Minus className="size-3.5" />
          </IconButton>
          <span className="telemetry w-10 text-center">{Math.round(scale * 100)}%</span>
          <IconButton
            label="Zoom in (+)"
            title="Zoom in (+)"
            onClick={() => canvasRef.current?.zoomBy(1.5)}
          >
            <Plus className="size-3.5" />
          </IconButton>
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

function SceneOverview({
  instances,
  lists,
}: {
  instances: Instance[]
  lists: VideoLists
}) {
  const summary = useMemo(() => {
    const classCounts = TAXONOMY.flatMap((group) => group.classes)
      .map((vehicleClass) => ({
        ...vehicleClass,
        count: instances.filter((instance) => instance.classKey === vehicleClass.key)
          .length,
      }))
      .filter((vehicleClass) => vehicleClass.count > 0)
    const vehicles = instances.filter((instance) =>
      isVehicleClassKey(instance.classKey)
    )
    const stuck = vehicles.filter((instance) => instance.vehicleStatus === "stuck")
    const passing = vehicles.filter((instance) => instance.vehicleStatus === "passing")
    const recoveryMethods = new Map<string, number>()
    const recoveryLinks = stuck.flatMap((target) => {
      const source = instances.find(
        (instance) => instance.id === target.recoveryVehicleId
      )
      if (source) {
        const method =
          source.classKey === "tractor" ? "towed_by_tractor" : "towed_by_vehicle"
        recoveryMethods.set(method, (recoveryMethods.get(method) ?? 0) + 1)
        for (const otherMethod of target.interventions ?? []) {
          if (
            otherMethod === "none" ||
            otherMethod === "towed_by_vehicle" ||
            otherMethod === "towed_by_tractor"
          )
            continue
          recoveryMethods.set(otherMethod, (recoveryMethods.get(otherMethod) ?? 0) + 1)
        }
        return [{ source, target }]
      }

      for (const method of target.interventions ?? []) {
        if (method === "none") continue
        recoveryMethods.set(method, (recoveryMethods.get(method) ?? 0) + 1)
      }
      return []
    })
    const methodRows = [...recoveryMethods.entries()]
      .map(([id, count]) => ({
        id,
        count,
        label: lists.interventions.find((method) => method.id === id)?.label ?? id,
      }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))

    return {
      classCounts,
      vehicles,
      stuck,
      passing,
      methodRows,
      recoveryLinks,
      unlinkedTows: stuck.filter(
        (target) =>
          target.recoveryVehicleId === undefined &&
          (target.interventions ?? []).some((id) =>
            ["towed_by_vehicle", "towed_by_tractor"].includes(id)
          )
      ),
    }
  }, [instances, lists.interventions])

  const largestMethodCount = Math.max(
    1,
    ...summary.methodRows.map((method) => method.count)
  )

  return (
    <section className="flex flex-col gap-3 border-b border-border px-3 py-3">
      <header className="flex items-baseline gap-2">
        <h2 className="eyebrow flex-1">Scene</h2>
        <span className="telemetry text-meta text-muted-foreground">
          {instances.length} {instances.length === 1 ? "instance" : "instances"}
        </span>
      </header>

      <div className="grid grid-cols-3 divide-x divide-border rounded-sm border border-border bg-sunk/40">
        {[
          { label: "Vehicles", count: summary.vehicles.length },
          { label: "Stuck", count: summary.stuck.length },
          { label: "Passing", count: summary.passing.length },
        ].map((metric) => (
          <div key={metric.label} className="min-w-0 px-2.5 py-1.5">
            <p className="truncate text-meta text-muted-foreground">{metric.label}</p>
            <p className="telemetry text-read text-foreground">{metric.count}</p>
          </div>
        ))}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="text-label text-foreground">Class breakdown</h3>
        {summary.classCounts.length === 0 ? (
          <p className="text-meta text-muted-foreground">No instances yet.</p>
        ) : (
          <div
            role="list"
            aria-label="Instances by class"
            className="grid grid-cols-2 gap-1.5"
          >
            {summary.classCounts.map((vehicleClass) => {
              const share = (vehicleClass.count / instances.length) * 100
              const shareLabel = share < 1 ? "<1%" : `${Math.round(share)}%`
              return (
                <div
                  key={vehicleClass.key}
                  role="listitem"
                  className="min-w-0 rounded-sm border border-border bg-sunk/40 px-2 py-1.5"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="min-w-0 flex-1 truncate text-meta text-muted-foreground">
                      {vehicleClass.label}
                    </span>
                    <span className="telemetry shrink-0 text-meta text-foreground">
                      {vehicleClass.count}
                      <span className="text-muted-foreground"> · {shareLabel}</span>
                    </span>
                  </div>
                  <div
                    aria-hidden="true"
                    className="mt-1.5 h-1 overflow-hidden rounded-full bg-sunk"
                  >
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${share}%`,
                        backgroundColor: vehicleClass.color,
                      }}
                    />
                  </div>
                </div>
              )
            })}
          </div>
        )}
      </div>

      {(summary.recoveryLinks.length > 0 ||
        summary.unlinkedTows.length > 0 ||
        summary.methodRows.length > 0) && (
        <div className="flex flex-col gap-2 border-t border-border pt-3">
          <h3 className="text-label text-foreground">Recovery</h3>
          {summary.recoveryLinks.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {summary.recoveryLinks.map(({ source, target }) => (
                <li
                  key={target.id}
                  className="rounded-sm border border-border px-2 py-1.5 text-meta text-muted-foreground"
                >
                  <span className="text-foreground">
                    {taxonomyClass(source.classKey)?.label ?? source.classKey} #
                    {source.id}
                  </span>{" "}
                  pulled{" "}
                  <span className="text-foreground">
                    {taxonomyClass(target.classKey)?.label ?? target.classKey} #
                    {target.id}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {summary.unlinkedTows.map((target) => (
            <p key={target.id} className="text-meta text-warning">
              Tow recorded for {taxonomyClass(target.classKey)?.label ?? "vehicle"} #
              {target.id}, but no pulling vehicle is linked.
            </p>
          ))}
          {summary.methodRows.length > 0 && (
            <div className="flex flex-col gap-1.5">
              {summary.methodRows.map((method) => (
                <div
                  key={method.id}
                  className="grid grid-cols-[minmax(0,1fr)_2.5rem] items-center gap-x-2 gap-y-1"
                >
                  <span className="truncate text-meta text-muted-foreground">
                    {method.label}
                  </span>
                  <span className="telemetry text-right text-meta text-foreground">
                    {method.count}
                  </span>
                  <div className="col-span-2 h-1.5 overflow-hidden rounded-full bg-sunk">
                    <div
                      className="h-full rounded-full bg-accent"
                      style={{
                        width: `${(method.count / largestMethodCount) * 100}%`,
                      }}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  )
}
