import { useEffect, useRef, useState, type ReactNode } from "react"
import { api, errorText } from "@/lib/api"
import { formatCount, formatTime } from "@/lib/format"
import type {
  LayerSummary,
  ProjectState,
  RecentProject,
  ReferenceName,
} from "@/lib/types"
import { useAccount } from "@/components/AccountProvider"
import { WindowFrame } from "@/components/WindowFrame"
import { Button, cn, ErrorLine, inputClass } from "@/components/ui"

/*
  TERRA's settings card: one row per choice, what it is and what it does on
  the left and its control on the right, so the eye runs down one column of
  names and another of states.
*/
const CARD =
  "divide-y divide-[rgb(var(--p-line)/0.3)] rounded-md border border-[rgb(var(--p-line)/0.45)] bg-panel"

function Row({
  title,
  description,
  children,
}: {
  title: string
  description?: string
  children: ReactNode
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-2 px-5 py-4">
      <div className="min-w-0 flex-1 basis-48">
        <p className="text-read font-medium text-foreground">{title}</p>
        {description && (
          <p className="mt-0.5 text-label text-muted-foreground">{description}</p>
        )}
      </div>
      <div className="min-w-0 basis-56">{children}</div>
    </div>
  )
}

/** A file or folder chosen with the system's dialog: the button, then what was chosen. */
function Chosen({
  label,
  path,
  busy,
  onChoose,
}: {
  label: string
  path: string
  busy: boolean
  onChoose: () => void
}) {
  return (
    <div className="flex min-w-0 items-center gap-2">
      <Button disabled={busy} onClick={onChoose}>
        {label}
      </Button>
      <span
        className={cn(
          "min-w-0 truncate text-meta",
          path ? "telemetry text-foreground" : "text-muted-foreground"
        )}
        title={path}
      >
        {path ? baseName(path) : "none chosen"}
      </span>
    </div>
  )
}

function baseName(path: string): string {
  return path.split("/").filter(Boolean).pop() ?? path
}

export function StartPage({ onOpen }: { onOpen: (p: ProjectState) => void }) {
  const [recent, setRecent] = useState<RecentProject[]>([])
  const [error, setError] = useState("")
  const [busy, setBusy] = useState(false)

  const [source, setSource] = useState("")
  const [layers, setLayers] = useState<LayerSummary[] | null>(null)
  const [dir, setDir] = useState("")
  const [name, setName] = useState("")
  const [annotator, setAnnotator] = useState("")

  const [kind, setKind] = useState<"points" | "video">("points")
  const [roadPath, setRoadPath] = useState("")
  const [reservePath, setReservePath] = useState("")
  const [boundariesPath, setBoundariesPath] = useState("")
  const [exportDir, setExportDir] = useState("")
  const [unicefDir, setUnicefDir] = useState("")

  const account = useAccount()
  const accountID = account.user?.id
  /** The name offered last, replaced when the account changes unless edited. */
  const offered = useRef("")

  // The list and the name offered are the account's, so both follow it.
  useEffect(() => {
    void api.recentProjects().then(setRecent)
    void api.defaultAnnotator().then((n) => {
      setAnnotator((cur) => (cur === "" || cur === offered.current ? n : cur))
      offered.current = n
    })
  }, [accountID])

  const run = async (f: () => Promise<void>) => {
    setError("")
    setBusy(true)
    try {
      await f()
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }

  const open = (folder: string) =>
    run(async () => {
      onOpen(await api.openProject(folder))
    })

  const chooseSource = () =>
    run(async () => {
      const path = await api.pickGeoPackage()
      if (!path) return
      setLayers(null)
      setSource(path)
      setLayers(await api.inspectGeoPackage(path))
    })

  const chooseDir = () =>
    run(async () => {
      const folder = await api.pickFolder(
        "Choose or create an empty folder for the project"
      )
      if (!folder) return
      setDir(folder)
      if (!name) setName(baseName(folder))
    })

  const create = () =>
    run(async () => {
      onOpen(await api.createProject({ dir, name, source_path: source, annotator }))
    })

  const chooseReference = (which: ReferenceName, set: (p: string) => void) =>
    run(async () => {
      const path = await api.pickReferenceFile(which)
      if (path) set(path)
    })

  const chooseUnicef = () =>
    run(async () => {
      const folder = await api.pickFolder("Choose the TERRA-unicef folder")
      if (!folder) return
      const found = await api.findUnicefFiles(folder)
      setUnicefDir(folder)
      setRoadPath(found.road_path)
      setReservePath(found.reserve_path)
      setBoundariesPath(found.boundaries_path)
      setExportDir(found.export_dir)
      if (!found.reserve_path)
        setError(
          "The folder has more than one reserve list; choose the one in force under Reserve list."
        )
    })

  const createVideo = () =>
    run(async () => {
      onOpen(
        await api.createVideoProject({
          dir,
          name,
          annotator,
          road_path: roadPath,
          reserve_path: reservePath,
          boundaries_path: boundariesPath,
          export_dir: exportDir,
        })
      )
    })

  const pointLayers = layers?.filter((l) => l.points && !l.problem) ?? []

  return (
    <WindowFrame backed>
      {/* The scroll reaches the card's edges, so its bar sits at the card's side. */}
      <div className="panel-scroll -mx-2 -mb-2 min-h-0 flex-1 overflow-y-auto px-8 pb-10">
        <div className="mx-auto grid w-full max-w-[1040px] grid-cols-[1fr_1.2fr] gap-x-8 gap-y-6 pt-8">
          <header className="col-span-2 flex items-start gap-6">
            <div className="min-w-0 flex-1">
              <p className="eyebrow">Annotation of GeoPackage points</p>
              <h1 className="mt-1.5 font-display text-hero font-semibold tracking-wide">
                Check each point against current imagery
              </h1>
              <p className="mt-3 max-w-[720px] text-read text-muted-foreground">
                For each point of a GeoPackage (a CNEFE school, a health facility), keep
                a screenshot of what the layer shows, a screenshot of what Google Maps
                shows at the same coordinates, and what is really there. The GeoPackage
                is only read; answers and screenshots go to a project folder.
              </p>
            </div>
            <AccountChip />
          </header>

          <section className="min-w-0">
            <div className="flex h-8 items-center justify-between gap-3">
              <h2 className="text-heading font-medium text-foreground">
                {account.user ? "Your projects" : "Open a project"}
              </h2>
              <Button
                disabled={busy}
                onClick={() =>
                  void run(async () => {
                    const folder = await api.pickFolder("Choose a project folder")
                    if (folder) onOpen(await api.openProject(folder))
                  })
                }
              >
                Choose folder…
              </Button>
            </div>
            <div className={cn(CARD, "mt-3")}>
              {recent.length === 0 && (
                <p className="px-5 py-4 text-label text-muted-foreground">
                  No project opened yet. A project opened or created here is listed.
                </p>
              )}
              {recent.map((r) => (
                <button
                  key={r.dir}
                  type="button"
                  disabled={!r.exists || busy}
                  onClick={() => void open(r.dir)}
                  title={r.dir}
                  className="flex w-full flex-col items-start gap-0.5 px-5 py-3 text-left transition-colors first:rounded-t-md last:rounded-b-md hover:bg-hover disabled:opacity-60 disabled:hover:bg-transparent"
                >
                  <span className="text-read font-medium text-foreground">
                    {r.name}
                  </span>
                  <span className="telemetry w-full truncate text-meta text-muted-foreground">
                    {r.dir}
                  </span>
                  <span
                    className={cn(
                      "text-meta",
                      r.exists ? "text-muted-foreground" : "text-destructive-quiet"
                    )}
                  >
                    {r.exists ? (
                      <>
                        opened{" "}
                        <span className="telemetry">{formatTime(r.opened_at)}</span>
                      </>
                    ) : (
                      "folder not found"
                    )}
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="min-w-0">
            <div className="flex h-8 items-center justify-between gap-3">
              <h2 className="text-heading font-medium text-foreground">New project</h2>
              <div
                role="radiogroup"
                aria-label="Kind of project"
                className="flex gap-1"
              >
                {(
                  [
                    ["points", "Points of a GeoPackage"],
                    ["video", "Video frames"],
                  ] as const
                ).map(([k, label]) => (
                  <button
                    key={k}
                    type="button"
                    role="radio"
                    aria-checked={kind === k}
                    onClick={() => setKind(k)}
                    className={cn(
                      "inline-flex h-7 items-center rounded-sm border px-2 text-label transition-colors",
                      kind === k
                        ? "border-primary/55 bg-accent-dim text-foreground"
                        : "border-line/40 bg-control text-muted-foreground hover:bg-hover hover:text-foreground"
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
            {kind === "video" ? (
              <div className={cn(CARD, "mt-3")}>
                <p className="px-5 py-4 text-label text-muted-foreground">
                  Frames taken from public videos of the road, each with its place, its
                  date and what it shows. Places are checked against TERRA-unicef&apos;s
                  reserve list, its road line and IBGE&apos;s municipal boundaries; no
                  frame from a reserved municipality is kept. The files are only read,
                  and pinned by their SHA-256.
                </p>
                <Row
                  title="TERRA-unicef folder"
                  description="Fills in the three files and the export folder from it."
                >
                  <Chosen
                    label="Choose folder…"
                    path={unicefDir}
                    busy={busy}
                    onChoose={() => void chooseUnicef()}
                  />
                </Row>
                <Row
                  title="Road line"
                  description="path_vertices.csv: lon, lat and km of each vertex."
                >
                  <Chosen
                    label="Choose .csv…"
                    path={roadPath}
                    busy={busy}
                    onChoose={() => void chooseReference("road", setRoadPath)}
                  />
                </Row>
                <Row title="Reserve list" description="A CSV with municipality_code.">
                  <Chosen
                    label="Choose .csv…"
                    path={reservePath}
                    busy={busy}
                    onChoose={() => void chooseReference("reserve", setReservePath)}
                  />
                </Row>
                <Row
                  title="Municipal boundaries"
                  description="IBGE's zipped shapefile, covering every reserved municipality."
                >
                  <Chosen
                    label="Choose .zip…"
                    path={boundariesPath}
                    busy={busy}
                    onChoose={() =>
                      void chooseReference("boundaries", setBoundariesPath)
                    }
                  />
                </Row>
                <Row
                  title="Project folder"
                  description="Answers and frames are kept here; keep it out of git."
                >
                  <Chosen
                    label="Choose folder…"
                    path={dir}
                    busy={busy}
                    onChoose={() => void chooseDir()}
                  />
                </Row>
                <Row
                  title="Export folder"
                  description="Each export goes to a new folder under it."
                >
                  <Chosen
                    label="Choose folder…"
                    path={exportDir}
                    busy={busy}
                    onChoose={() =>
                      void run(async () => {
                        const folder = await api.pickFolder(
                          "Choose the folder exports of video frames go under"
                        )
                        if (folder) setExportDir(folder)
                      })
                    }
                  />
                </Row>
                <Row title="Project name">
                  <input
                    className={inputClass}
                    aria-label="Project name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Row>
                <Row title="Annotator" description="Recorded with every answer.">
                  <input
                    className={inputClass}
                    aria-label="Annotator"
                    value={annotator}
                    onChange={(e) => setAnnotator(e.target.value)}
                  />
                </Row>
                <div className="flex justify-end px-5 py-4">
                  <Button
                    tone="primary"
                    size="commit"
                    disabled={
                      busy || !roadPath || !reservePath || !boundariesPath || !dir
                    }
                    onClick={() => void createVideo()}
                  >
                    {busy ? "Reading the files…" : "Create project"}
                  </Button>
                </div>
              </div>
            ) : (
              <div className={cn(CARD, "mt-3")}>
                <Row
                  title="GeoPackage to annotate"
                  description="Only read, never written."
                >
                  <Chosen
                    label="Choose .gpkg…"
                    path={source}
                    busy={busy}
                    onChoose={() => void chooseSource()}
                  />
                </Row>
                {layers && (
                  <div className="px-5 py-3">
                    <p className="mb-2 text-label text-muted-foreground">
                      {pointLayers.length} point{" "}
                      {pointLayers.length === 1 ? "layer" : "layers"} to annotate; the
                      others can be shown on the map for context.
                    </p>
                    <ul className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-label">
                      {layers.map((l) => (
                        <li
                          key={l.name}
                          className={cn(
                            "truncate",
                            l.points && !l.problem
                              ? "text-foreground"
                              : "text-muted-foreground"
                          )}
                          title={l.problem || l.description}
                        >
                          <span className="font-mono">{l.name}</span>{" "}
                          <span className="text-meta text-muted-foreground">
                            {l.geometry_type.toLowerCase()},{" "}
                            <span className="telemetry">
                              {formatCount(l.feature_count)}
                            </span>
                            {l.problem ? ", cannot be read" : ""}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <Row
                  title="Project folder"
                  description="Answers and screenshots are kept here."
                >
                  <Chosen
                    label="Choose folder…"
                    path={dir}
                    busy={busy}
                    onChoose={() => void chooseDir()}
                  />
                </Row>
                <Row title="Project name">
                  <input
                    className={inputClass}
                    aria-label="Project name"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                  />
                </Row>
                <Row title="Annotator" description="Recorded with every answer.">
                  <input
                    className={inputClass}
                    aria-label="Annotator"
                    value={annotator}
                    onChange={(e) => setAnnotator(e.target.value)}
                  />
                </Row>
                <div className="flex justify-end px-5 py-4">
                  <Button
                    tone="primary"
                    size="commit"
                    disabled={busy || !source || !dir || pointLayers.length === 0}
                    onClick={() => void create()}
                  >
                    Create project
                  </Button>
                </div>
              </div>
            )}
          </section>
          <div className="col-span-2">
            <ErrorLine text={error} onDismiss={() => setError("")} />
          </div>
        </div>
      </div>
    </WindowFrame>
  )
}

/**
 * Who is signed in, at the start screen's top right: the photo and the name,
 * which open the profile, or the way to sign in. The account is optional, and
 * the menu under the application's mark holds the same choices.
 */
function AccountChip() {
  const { user, problem, show } = useAccount()
  if (problem)
    return (
      <p className="max-w-64 shrink-0 text-meta text-destructive-quiet" title={problem}>
        TERRA account unavailable: {problem}
      </p>
    )
  if (!user)
    return (
      <div className="flex shrink-0 flex-col items-end gap-1">
        <Button onClick={() => show("sign-in")}>Sign in</Button>
        <span className="text-meta text-muted-foreground">
          Optional; the TERRA account is shared with TERRA Earth Observation.
        </span>
      </div>
    )
  return (
    <button
      type="button"
      onClick={() => show("profile")}
      title="Open the profile"
      className="flex shrink-0 items-center gap-2.5 rounded-full py-1 pr-3 pl-1 transition-colors hover:bg-hover"
    >
      <span className="flex size-9 items-center justify-center overflow-hidden rounded-full bg-control text-read text-muted-foreground">
        {user.avatar_uri ? (
          <img
            src={user.avatar_uri}
            alt=""
            className="size-full object-cover"
            draggable={false}
          />
        ) : (
          <span aria-hidden>{user.display_name.slice(0, 1).toUpperCase()}</span>
        )}
      </span>
      <span className="flex min-w-0 flex-col items-start">
        <span className="max-w-48 truncate text-read font-medium text-foreground">
          {user.display_name}
        </span>
        <span className="telemetry max-w-48 truncate text-meta text-muted-foreground">
          {user.email}
        </span>
      </span>
    </button>
  )
}
