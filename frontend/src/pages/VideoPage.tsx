import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { api, errorText } from "@/lib/api"
import { formatCount } from "@/lib/format"
import type {
  Frame,
  ProjectState,
  Reference,
  ReferenceName,
  VideoLists,
  VideoRecords,
} from "@/lib/types"
import { formatOffset, framesBySite, parseLocalKm } from "@/lib/videoFrame"
import {
  FrameForm,
  frameState,
  newFrameState,
  restoreFrameState,
  type FrameFormState,
} from "@/components/FrameForm"
import {
  FrameWorkspace,
  workspaceSnapshotFromAnnotations,
  type WorkspaceSnapshot,
} from "@/pages/FrameWorkspace"
import type { Tool } from "@/components/segmentation/ToolRail"
import type { Instance } from "@/lib/annotations"
import { LineExport, LineFiles, Plus, Warning } from "@/components/icons"
import { Rail } from "@/components/Rail"
import { PathPlace, ProjectCrumb, WindowFrame } from "@/components/WindowFrame"
import {
  Button,
  cn,
  Dialog,
  Field,
  inputClass,
  Panel,
  PanelHeader,
  Toast,
  type ToastTone,
} from "@/components/ui"

const REFERENCES: { name: ReferenceName; what: string }[] = [
  { name: "road", what: "Road line" },
  { name: "reserve", what: "Reserve list" },
  { name: "boundaries", what: "Municipal boundaries" },
]

function baseName(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? path
}

/** The workspace marks of a saved frame, or of the one unsaved frame. */
function workspaceStateKey(frameId: number | null): string {
  return frameId === null ? "new" : `frame:${frameId}`
}

const EMPTY_INSTANCES: Instance[] = []
const EMPTY_HIDDEN_CLASSES = new Set<string>()

/** The reference files of the project, each with its hash and status. */
function ReferencesDialog({
  project,
  onClose,
  onChange,
  onError,
}: {
  project: ProjectState
  onClose: () => void
  onChange: (p: ProjectState) => void
  onError: (text: string) => void
}) {
  const video = project.info.video
  const [pending, setPending] = useState<{ name: ReferenceName; path: string } | null>(
    null
  )
  const [kmZeroText, setKmZeroText] = useState(() =>
    project.info.video ? String(project.info.video.km_zero) : ""
  )
  if (!video) return null
  const relink = async (name: ReferenceName, path: string, accept: boolean) => {
    try {
      onChange(await api.relinkReference(name, path, accept))
      setPending(null)
    } catch (e) {
      const text = errorText(e)
      if (!accept && text.includes("different SHA-256")) setPending({ name, path })
      else onError(text)
    }
  }
  const choose = async (name: ReferenceName) => {
    try {
      const path = await api.pickReferenceFile(name)
      if (path) await relink(name, path, false)
    } catch (e) {
      onError(errorText(e))
    }
  }
  const chooseExportDir = async () => {
    try {
      const dir = await api.pickFolder(
        "Choose the folder exports of video frames go under"
      )
      if (dir) onChange(await api.setVideoExportDir(dir))
    } catch (e) {
      onError(errorText(e))
    }
  }
  const saveKmZero = async () => {
    const n = parseLocalKm(kmZeroText)
    if (n === null || n < 0) {
      onError("The local km 0 must be a road km from 0.")
      return
    }
    try {
      onChange(await api.setVideoKmZero(n))
    } catch (e) {
      onError(errorText(e))
    }
  }
  return (
    <Dialog eyebrow="Video frames" title="Files of the project" onClose={onClose} wide>
      <div className="flex flex-col gap-3">
        <p className="text-label text-muted-foreground">
          Places are checked against these files, each pinned by its SHA-256. A file
          whose hash changed is not read until it is accepted here, since another
          reserve list could let a reserved municipality through.
        </p>
        {REFERENCES.map(({ name, what }) => {
          const r: Reference = video[name]
          return (
            <div
              key={name}
              className="flex items-center gap-3 rounded-sm border border-border px-3 py-2"
            >
              <div className="min-w-0 flex-1">
                <p className="text-read text-foreground">{what}</p>
                <p
                  className="telemetry truncate text-meta text-muted-foreground"
                  title={r.path}
                >
                  {r.path}
                </p>
                <p className="telemetry text-meta text-muted-foreground">
                  SHA-256 {r.sha256.slice(0, 16)}… · {formatCount(r.bytes)} bytes
                </p>
              </div>
              <span
                className={cn(
                  "text-label",
                  r.status === "same" ? "text-success" : "text-destructive-quiet"
                )}
              >
                {r.status === "same"
                  ? "as recorded"
                  : r.status === "changed"
                    ? "changed"
                    : "missing"}
              </span>
              {r.status === "changed" && (
                <Button size="dense" onClick={() => setPending({ name, path: r.path })}>
                  Accept this file
                </Button>
              )}
              <Button size="dense" onClick={() => void choose(name)}>
                Locate…
              </Button>
            </div>
          )
        })}
        <div className="flex items-center gap-3 rounded-sm border border-border px-3 py-2">
          <div className="min-w-0 flex-1">
            <p className="text-read text-foreground">Export folder</p>
            <p
              className="telemetry truncate text-meta text-muted-foreground"
              title={video.export_dir}
            >
              {video.export_dir || "not chosen"}
            </p>
          </div>
          <Button size="dense" onClick={() => void chooseExportDir()}>
            Choose…
          </Button>
        </div>
        <div className="rounded-sm border border-border px-3 py-2">
          <Field
            label="Local km 0 = road km"
            hint="The road km where the videos' km count starts. Altamira is local km 0; the measured road km there is 2484.4. A km counted from Altamira becomes a point on the road line through this calibration."
          >
            <div className="flex items-center gap-2">
              <input
                className={inputClass}
                inputMode="decimal"
                placeholder={String(video.km_zero)}
                value={kmZeroText}
                onChange={(e) => setKmZeroText(e.target.value)}
              />
              <Button
                size="dense"
                disabled={kmZeroText.trim() === ""}
                onClick={() => void saveKmZero()}
              >
                Save
              </Button>
            </div>
          </Field>
          <p className="text-meta text-muted-foreground">
            Now road km {video.km_zero}; the measured default is {video.km_zero_default}
            .
          </p>
        </div>
        {pending && (
          <div className="flex items-center gap-3 rounded-sm border border-warning/40 bg-warning/10 px-3 py-2 text-label text-warning">
            <Warning className="size-4 shrink-0" />
            <span className="flex-1">
              {baseName(pending.path)} is not the file the project was made with. Accept
              it only if it is the same list or line, corrected; the previous record is
              kept.
            </span>
            <Button
              size="dense"
              onClick={() => void relink(pending.name, pending.path, true)}
            >
              Accept
            </Button>
          </div>
        )}
      </div>
    </Dialog>
  )
}

/**
 * A project of video frames: the frames listed site by site, and the form.
 * A press on the image opens the workspace it is annotated in. The page shows
 * no model output, no rain and no road layer: the annotator records what the
 * image shows before anyone compares it with a model.
 */
export function VideoPage({
  project,
  onProjectChange,
  onClose,
}: {
  project: ProjectState
  onProjectChange: (p: ProjectState) => void
  onClose: () => void
}) {
  const info = project.info
  const [lists, setLists] = useState<VideoLists | null>(null)
  const [records, setRecords] = useState<VideoRecords>({
    videos: [],
    sites: [],
    frames: [],
  })
  const [selected, setSelected] = useState<number | null>(null)
  const [form, setForm] = useState<FrameFormState>(() => newFrameState())
  const [error, setError] = useState("")
  const [notice, setNotice] = useState<{ text: string; tone: ToastTone } | null>(null)
  const [filesOpen, setFilesOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  /** the frame's image as the form shows it, while the workspace is open */
  const [workspace, setWorkspace] = useState<{
    src: string
    tool?: Tool
    key: string
    initial?: WorkspaceSnapshot
  } | null>(null)
  /**
   * The marks each frame had when its workspace was last closed. They live for
   * the page, not the project, so returning to the form does not discard them.
   */
  const workspaceStates = useRef(new Map<string, WorkspaceSnapshot>())

  const reload = useCallback(async () => {
    const next = await api.videoRecords()
    setRecords(next)
    return next
  }, [])
  /*
    The form in progress is kept in the project folder as it changes, and
    brought back when the page opens, so closing or rebuilding the
    application loses nothing typed. Keeping starts only once the draft has
    been read, or the blank form would overwrite it.
  */
  const [draftRead, setDraftRead] = useState(false)
  useEffect(() => {
    void api.videoLists().then(setLists)
    reload()
      .then(async (records) => {
        const text = await api.frameDraft()
        const kept = text ? restoreFrameState(text) : null
        setDraftRead(true)
        if (!kept) return
        if (kept.frameId !== null && !records.frames.some((f) => f.id === kept.frameId))
          return
        setSelected(kept.frameId)
        setForm(kept)
        setNotice({
          text: "The frame in progress was brought back as it was left.",
          tone: "info",
        })
      })
      // A draft that could not be read is not written over.
      .catch((e) =>
        setError(`The frame in progress could not be read: ${errorText(e)}`)
      )
  }, [reload])
  useEffect(() => {
    if (!draftRead) return
    const t = window.setTimeout(() => {
      api
        .keepFrameDraft(JSON.stringify(form))
        .catch((e) =>
          setError(`The frame in progress could not be kept: ${errorText(e)}`)
        )
    }, 400)
    return () => window.clearTimeout(t)
  }, [form, draftRead])
  useEffect(() => {
    if (!notice) return
    const t = window.setTimeout(() => setNotice(null), 6000)
    return () => window.clearTimeout(t)
  }, [notice])

  const frame = useMemo(
    () => records.frames.find((f) => f.id === selected) ?? null,
    [records.frames, selected]
  )
  const annotationSnapshot = workspaceStates.current.get(
    workspaceStateKey(form.frameId)
  )
  const groups = useMemo(() => framesBySite(records.sites, records.frames), [records])
  const videoOf = (id: number) => records.videos.find((v) => v.id === id)

  const open = (f: Frame) => {
    setSelected(f.id)
    setForm(frameState(f))
  }
  const startNew = () => {
    workspaceStates.current.delete("new")
    setSelected(null)
    setForm(newFrameState())
  }
  const onSaved = async (f: Frame, next: boolean) => {
    const wasNew = form.frameId === null
    await reload()
    /*
      The marks of the frame just saved move from the one unsaved frame to its
      id, so opening it again in this page still shows what was drawn. The next
      blank frame starts with none.
    */
    if (wasNew) {
      const state = workspaceStates.current.get("new")
      if (state) workspaceStates.current.set(workspaceStateKey(f.id), state)
      workspaceStates.current.delete("new")
    }
    if (next) {
      setSelected(null)
      setForm(newFrameState({ ...form, videoId: f.video_id, siteId: f.site_id }))
      setNotice({
        text: `Frame ${f.id} saved. The next frame keeps its video, site, date and place.`,
        tone: "success",
      })
    } else {
      setSelected(f.id)
      setForm(frameState(f))
      setNotice({
        text: `Frame ${f.id} saved, revision ${f.revision}.`,
        tone: "success",
      })
    }
  }
  // A saved frame's video, site, date and place carry over, as after
  // "Save and next frame"; its own answers about the road do not.
  const nextFrom = (f: Frame) => {
    workspaceStates.current.delete("new")
    setSelected(null)
    setForm(newFrameState(frameState(f)))
    setNotice({
      text: "New frame from the same video: its video, site, date and place are kept.",
      tone: "info",
    })
  }
  const onError = useCallback((t: string) => setError(t), [])
  const onNotice = useCallback((t: string) => setNotice({ text: t, tone: "info" }), [])

  /*
    The blur tool hands back the frame Go kept in the cache. It becomes the
    form's image and the picture in the workspace at once; the confirmation
    box is reset, since covering every face and plate is the annotator's call.
  */
  const onWorkspaceImage = useCallback((path: string, src: string) => {
    setForm((f) => ({ ...f, imagePath: path, blurred: false }))
    setWorkspace((w) => (w ? { ...w, src } : w))
  }, [])

  const openWorkspace = (src: string, tool?: Tool) => {
    const key = workspaceStateKey(form.frameId)
    const saved = form.answer.annotations
    const initial =
      workspaceStates.current.get(key) ??
      (saved ? workspaceSnapshotFromAnnotations(saved) : undefined)
    setWorkspace({ src, tool, key, initial })
  }

  const closeWorkspace = (state: WorkspaceSnapshot) => {
    if (workspace) workspaceStates.current.set(workspace.key, state)
    const instances = state.history.present
    setForm((current) => ({
      ...current,
      answer: {
        ...current.answer,
        annotations:
          instances.length > 0 || state.annotationVersion >= 2
            ? { version: state.annotationVersion, instances }
            : undefined,
      },
    }))
    setWorkspace(null)
  }

  /*
    A new frame's picture can be replaced while its form is shown. Marks drawn
    on the old picture would sit on the wrong ground, so they are dropped. A
    blur changes the image inside the workspace, where the marks stay.
  */
  const lastNewImage = useRef(form.imagePath)
  useEffect(() => {
    if (form.frameId !== null) {
      lastNewImage.current = form.imagePath
      return
    }
    if (lastNewImage.current === form.imagePath) return
    lastNewImage.current = form.imagePath
    if (workspace) return
    workspaceStates.current.delete("new")
  }, [form.imagePath, form.frameId, workspace])

  const exportFrames = async () => {
    setBusy(true)
    try {
      let state = project
      if (!info.video?.export_dir) {
        const dir = await api.pickFolder(
          "Choose the folder exports of video frames go under"
        )
        if (!dir) return
        state = await api.setVideoExportDir(dir)
        onProjectChange(state)
      }
      const res = await api.exportVideoFrames()
      setNotice({
        text: `Exported ${res.frames} ${res.frames === 1 ? "frame" : "frames"} of ${res.sites} ${res.sites === 1 ? "site" : "sites"} to ${res.dir}.`,
        tone: "success",
      })
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const video = info.video
  const badFiles = video
    ? REFERENCES.filter(({ name }) => video[name].status !== "same").map(
        ({ what }) => what
      )
    : []

  return (
    <WindowFrame
      path={[
        <ProjectCrumb
          key="p"
          name={info.name}
          dir={info.dir}
          actions={[
            {
              icon: LineFiles,
              label: "Files…",
              title:
                "Files: the road line, the reserve list and the municipal boundaries the places are checked against",
              onSelect: () => setFilesOpen(true),
            },
            {
              icon: LineExport,
              label: "Export",
              title:
                "Export: the frames, their sites and their history, to a new folder",
              disabled: busy,
              onSelect: () => void exportFrames(),
            },
          ]}
          onOpen={(dir) =>
            void api
              .openProject(dir)
              .then(onProjectChange)
              .catch((e) => setError(errorText(e)))
          }
          onClose={onClose}
        />,
        <PathPlace key="k" current={!workspace}>
          Video frames
        </PathPlace>,
        ...(workspace
          ? [
              <PathPlace key="w" current>
                Workspace
              </PathPlace>,
            ]
          : []),
      ]}
      rail={<Rail />}
      panels
    >
      {badFiles.length > 0 && (
        <div className="card-notice flex shrink-0 items-center gap-3 rounded-md border border-destructive-quiet/35 bg-destructive/15 px-3 py-2 text-label text-destructive-quiet">
          <Warning className="size-4 shrink-0" />
          <span className="flex-1">
            {badFiles.join(", ")}: not the file the project was made with, or not at its
            path. Places cannot be checked, so no frame can be saved until it is
            relinked.
          </span>
          <Button size="dense" onClick={() => setFilesOpen(true)}>
            Files…
          </Button>
        </div>
      )}

      {workspace && lists ? (
        <FrameWorkspace
          src={workspace.src}
          frame={frame}
          form={form}
          lists={lists}
          videos={records.videos}
          sites={records.sites}
          kmZero={info.video?.km_zero ?? null}
          initialTool={workspace.tool}
          initial={workspace.initial}
          onBack={closeWorkspace}
          onImageChanged={onWorkspaceImage}
          onNotice={onNotice}
        />
      ) : (
        <div className="panel-row flex min-h-0 flex-1 gap-2">
          <Panel className="w-[300px] shrink-0">
            <PanelHeader
              title="Frames"
              detail={
                <>
                  <span className="telemetry">
                    {formatCount(records.frames.length)}
                  </span>{" "}
                  in <span className="telemetry">{formatCount(groups.length)}</span>{" "}
                  {groups.length === 1 ? "site" : "sites"}
                </>
              }
            >
              <Button
                size="dense"
                onClick={startNew}
                title="A blank frame. To keep a frame's video, site, date and place, open it and use New frame from this video."
              >
                <Plus className="size-3.5" />
                New frame
              </Button>
            </PanelHeader>
            <div className="panel-scroll min-h-0 flex-1 overflow-y-auto py-1">
              {groups.length === 0 && (
                <p className="px-3 py-2 text-label text-muted-foreground">
                  No frame yet. A saved frame is listed under its site, in the order of
                  its recording date.
                </p>
              )}
              {groups.map((g) => (
                <div key={g.site.id} className="pb-1">
                  <p
                    className="truncate px-3 pt-2 pb-1 text-label font-medium text-foreground"
                    title={g.site.label}
                  >
                    {g.site.label}
                  </p>
                  {g.frames.map((f) => {
                    const v = videoOf(f.video_id)
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => open(f)}
                        className={cn(
                          "flex w-full flex-col items-start px-3 py-1 text-left hover:bg-hover",
                          f.id === selected && "bg-selected"
                        )}
                      >
                        <span className="flex w-full items-baseline gap-2 text-label">
                          <span className="telemetry text-foreground">
                            {f.answer.recorded_date === "unknown"
                              ? "date unknown"
                              : f.answer.recorded_date}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-muted-foreground">
                            {
                              lists?.mechanisms.find((m) => m.id === f.answer.mechanism)
                                ?.label
                            }
                          </span>
                          {f.test_period.in_test && (
                            <span
                              className="text-meta text-warning"
                              title={f.test_period.reason}
                            >
                              test years
                            </span>
                          )}
                        </span>
                        <span className="telemetry w-full truncate text-meta text-muted-foreground">
                          {v?.platform} · {formatOffset(f.offset_s)} · frame {f.id}
                        </span>
                      </button>
                    )
                  })}
                </div>
              ))}
            </div>
          </Panel>

          <Panel className="min-w-0 flex-1">
            <PanelHeader
              title={frame ? `Frame ${frame.id}` : "New frame"}
              detail={
                frame
                  ? frame.site_label
                  : "Place first: the image is taken in only once the place passes the reserve check."
              }
            />
            {lists && (
              <FrameForm
                key={selected ?? "new"}
                lists={lists}
                videos={records.videos}
                sites={records.sites}
                kmZero={info.video?.km_zero ?? null}
                frame={frame}
                form={form}
                onChange={(next) => {
                  if (form.frameId === null && next.imagePath !== form.imagePath)
                    workspaceStates.current.delete("new")
                  setForm(next)
                }}
                onSaved={(f, next) => void onSaved(f, next)}
                onNextFrom={nextFrom}
                onError={onError}
                onNotice={onNotice}
                onOpenWorkspace={openWorkspace}
                annotationInstances={
                  annotationSnapshot?.history.present ??
                  form.answer.annotations?.instances ??
                  EMPTY_INSTANCES
                }
                hiddenAnnotationClasses={
                  annotationSnapshot?.hidden ?? EMPTY_HIDDEN_CLASSES
                }
              />
            )}
          </Panel>
        </div>
      )}

      {(error || notice) && (
        <div className="pointer-events-none fixed right-4 bottom-4 z-40 flex flex-col items-end gap-2.5">
          {notice && (
            <div className="pointer-events-auto">
              <Toast
                tone={notice.tone}
                text={notice.text}
                onDismiss={() => setNotice(null)}
              />
            </div>
          )}
          {error && (
            <div className="pointer-events-auto">
              <Toast tone="error" text={error} onDismiss={() => setError("")} />
            </div>
          )}
        </div>
      )}

      {filesOpen && (
        <ReferencesDialog
          project={project}
          onClose={() => setFilesOpen(false)}
          onChange={onProjectChange}
          onError={onError}
        />
      )}
    </WindowFrame>
  )
}
