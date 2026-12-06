import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
  type ReactNode,
} from "react"
import { OnFileDrop, OnFileDropOff } from "../../wailsjs/runtime/runtime"
import { api, errorText, imageURL } from "@/lib/api"
import { parseLocation } from "@/lib/coordinates"
import { formatNumber, formatTime } from "@/lib/format"
import type {
  Frame,
  FrameAnswer,
  FrameCheck,
  FrameDraft,
  Municipality,
  Place,
  Precision,
  Site,
  VehicleCount,
  Video,
  VideoLists,
  VideoRow,
} from "@/lib/types"
import {
  emptyAnswer,
  formatOffset,
  normalizeDate,
  normalizeTime,
  parseOffset,
  placeForPrecision,
  setVehicleCount,
  missingForSave,
  setGradeCount,
  toggleGrade,
  toggleIntervention,
  toggleVehicle,
  UNKNOWN,
} from "@/lib/videoFrame"
import { ChoiceGroup, Choices, ToggleChip } from "@/components/Choices"
import { BlurEditor } from "@/components/BlurEditor"
import { Check, ImageSquare, Warning } from "@/components/icons"
import { MunicipalityPicker } from "@/components/MunicipalityPicker"
import { Button, cn, Field, inputClass } from "@/components/ui"

/** What the form holds as typed; draft() turns it into what Go checks. */
export interface FrameFormState {
  frameId: number | null
  videoId: number | null
  newVideo: Video
  publishedText: string
  offsetText: string
  imagePath: string
  blurred: boolean
  siteId: number | null
  newSiteLabel: string
  answer: FrameAnswer
  dateText: string
  timeText: string
  kmText: string
  coordText: string
  municipalities: Municipality[]
  acceptTestPeriod: boolean
  openedAt: string
}

function emptyVideo(): Video {
  return {
    url: "",
    platform: "",
    published_as_shown: "",
    published_date: "",
    file_sha256: "",
    file_bytes: null,
  }
}

/** A blank frame, keeping from `keep` the video, site, date and place. */
export function newFrameState(keep?: FrameFormState): FrameFormState {
  const base: FrameFormState = {
    frameId: null,
    videoId: null,
    newVideo: emptyVideo(),
    publishedText: "",
    offsetText: "",
    imagePath: "",
    blurred: false,
    siteId: null,
    newSiteLabel: "",
    answer: emptyAnswer(),
    dateText: "",
    timeText: "",
    kmText: "",
    coordText: "",
    municipalities: [],
    acceptTestPeriod: false,
    openedAt: new Date().toISOString(),
  }
  if (!keep) return base
  return {
    ...base,
    videoId: keep.videoId,
    newVideo: keep.newVideo,
    publishedText: keep.publishedText,
    siteId: keep.siteId,
    newSiteLabel: keep.newSiteLabel,
    answer: {
      ...emptyAnswer(),
      recorded_date: keep.answer.recorded_date,
      recorded_time: keep.answer.recorded_time,
      date_source: keep.answer.date_source,
      place: keep.answer.place,
    },
    dateText: keep.dateText,
    timeText: keep.timeText,
    kmText: keep.kmText,
    coordText: keep.coordText,
    municipalities: keep.municipalities,
  }
}

/**
 * The form as a draft kept it, laid over a blank one, so a field the draft
 * lacks (a place taken out because it touched the reserve, or a field added
 * since) starts blank. Null when the text is not a draft.
 */
export function restoreFrameState(text: string): FrameFormState | null {
  let d: Partial<FrameFormState>
  try {
    d = JSON.parse(text) as Partial<FrameFormState>
  } catch {
    return null
  }
  if (typeof d !== "object" || d === null) return null
  const blank = newFrameState()
  return {
    ...blank,
    ...d,
    newVideo: { ...blank.newVideo, ...d.newVideo },
    answer: {
      ...blank.answer,
      ...d.answer,
      place: { ...blank.answer.place, ...d.answer?.place },
    },
  }
}

/** The form holding a saved frame, whose video and image stay as they are. */
export function frameState(f: Frame): FrameFormState {
  const a = f.answer
  const place = a.place
  return {
    ...newFrameState(),
    frameId: f.id,
    videoId: f.video_id,
    offsetText: formatOffset(f.offset_s),
    blurred: f.blurred,
    siteId: f.site_id,
    answer: {
      ...a,
      vehicles_stuck: a.vehicles_stuck ?? [],
      vehicles_passing: a.vehicles_passing ?? [],
      observations: a.observations ?? "",
      interventions: a.interventions ?? [],
      place: { ...place, municipalities: place.municipalities ?? [] },
    },
    dateText: a.recorded_date,
    timeText: a.recorded_time,
    kmText: place.km === null ? "" : String(place.km),
    coordText:
      place.lon !== null && place.lat !== null ? `${place.lat}, ${place.lon}` : "",
    municipalities: f.found,
  }
}

/** A name in lower case without accents, as the Go side folds it. */
function fold(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/['\u2019]/g, "")
    .replace(/-/g, " ")
    .split(/\s+/)
    .filter(Boolean)
    .join(" ")
}

/** A Go error, which starts in lower case, as a sentence for the page. */
function sentence(text: string): string {
  const t = text.charAt(0).toUpperCase() + text.slice(1)
  return /[.!?]$/.test(t) ? t : t + "."
}

function draft(s: FrameFormState): FrameDraft {
  const date = normalizeDate(s.dateText)
  const time = normalizeTime(s.timeText)
  const published = normalizeDate(s.publishedText)
  const km = s.kmText.trim() === "" ? null : Number(s.kmText.replace(",", "."))
  const place: Place = {
    ...s.answer.place,
    km: km !== null && Number.isFinite(km) ? km : null,
    municipalities: s.municipalities.map((m) => m.code),
  }
  return {
    frame_id: s.frameId,
    video_id: s.videoId,
    video:
      s.videoId === null
        ? { ...s.newVideo, published_date: published ?? s.publishedText.trim() }
        : null,
    offset_s: parseOffset(s.offsetText) ?? -1,
    image_path: s.imagePath,
    blurred: s.blurred,
    site_id: s.siteId,
    new_site_label: s.siteId === null ? s.newSiteLabel : "",
    answer: {
      ...s.answer,
      recorded_date: date ?? s.dateText.trim(),
      recorded_time: time ?? s.timeText.trim(),
      place,
    },
    accept_test_period: s.acceptTestPeriod,
    opened_at: s.openedAt,
  }
}

// Wails hands a dropped file only to an element that declares this.
const DROP_TARGET = { "--wails-drop-target": "drop" } as CSSProperties

const RESERVED_NOTICE =
  "This place is in a reserved municipality: the frame is not kept and nothing about it is stored. The place has been cleared."

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-3 border-b border-border px-4 py-4 last:border-b-0">
      <h3 className="eyebrow">{title}</h3>
      {children}
    </section>
  )
}

/** A small count field beside a chosen chip; empty when not counted. */
function CountField({
  label,
  value,
  onChange,
}: {
  label: string
  value: number | null
  onChange: (text: string) => void
}) {
  return (
    <input
      className={cn(inputClass, "h-7 w-12 px-1.5 text-center")}
      aria-label={label}
      placeholder="n"
      inputMode="numeric"
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
    />
  )
}

/**
 * The kinds of vehicle in a frame. Stuck vehicles take a count each; passing
 * ones (when `grades` is given) take, for each kind marked, how many got
 * through at each grade of difficulty.
 */
function Vehicles({
  label,
  options,
  grades,
  list,
  onChange,
}: {
  label: string
  options: VideoLists["vehicles"]
  grades?: VideoLists["difficulty"]
  list: VehicleCount[]
  onChange: (v: VehicleCount[]) => void
}) {
  const graded = grades ? list.filter((v) => v.kind !== "cannot_tell") : []
  return (
    <ChoiceGroup
      label={label}
      hint={
        grades
          ? "Several allowed; for each, how it got through, with how many at each grade if counted."
          : "Several allowed; a count is optional."
      }
    >
      <div className="flex flex-wrap gap-1">
        {options.map((o) => {
          const marked = list.find((v) => v.kind === o.id)
          return (
            <span key={o.id} className="inline-flex items-center gap-1">
              <ToggleChip
                on={!!marked}
                onToggle={() => onChange(toggleVehicle(list, o.id))}
              >
                {o.label}
              </ToggleChip>
              {marked && !grades && o.id !== "cannot_tell" && (
                <CountField
                  label={`How many: ${o.label}`}
                  value={marked.count}
                  onChange={(t) => onChange(setVehicleCount(list, o.id, t))}
                />
              )}
            </span>
          )
        })}
      </div>
      {grades && graded.length > 0 && (
        <div className="mt-1 flex flex-col gap-1.5 rounded-sm border border-border bg-sunk p-2">
          {graded.map((v) => {
            const name = options.find((o) => o.id === v.kind)?.label ?? v.kind
            const chosen = v.difficulty ?? []
            return (
              <div key={v.kind} className="flex flex-wrap items-center gap-1">
                <span
                  className={cn(
                    "w-28 shrink-0 text-label",
                    chosen.length === 0 ? "text-warning" : "text-foreground"
                  )}
                >
                  {name}
                </span>
                {grades.map((g) => {
                  const at = chosen.find((c) => c.grade === g.id)
                  return (
                    <span key={g.id} className="inline-flex items-center gap-1">
                      <ToggleChip
                        on={!!at}
                        onToggle={() => onChange(toggleGrade(list, v.kind, g.id))}
                      >
                        {g.label}
                      </ToggleChip>
                      {at && (
                        <CountField
                          label={`How many ${name} ${g.label}`}
                          value={at.count}
                          onChange={(t) =>
                            onChange(setGradeCount(list, v.kind, g.id, t))
                          }
                        />
                      )}
                    </span>
                  )
                })}
              </div>
            )
          })}
        </div>
      )}
    </ChoiceGroup>
  )
}

/** The video-frame form: what the frame is from, where, and what it shows. */
export function FrameForm({
  lists,
  videos,
  sites,
  frame,
  form,
  onChange,
  onSaved,
  onNextFrom,
  onError,
  onNotice,
  onOpenWorkspace,
}: {
  lists: VideoLists
  videos: VideoRow[]
  sites: Site[]
  /** the saved frame the form holds, null for a new one */
  frame: Frame | null
  form: FrameFormState
  onChange: (f: FrameFormState) => void
  onSaved: (f: Frame, next: boolean) => void
  /** a new frame keeping a saved frame's video, site, date and place */
  onNextFrom: (f: Frame) => void
  onError: (text: string) => void
  onNotice: (text: string) => void
  /** opens the image workspace on the frame as the form shows it */
  onOpenWorkspace: (src: string) => void
}) {
  const [check, setCheck] = useState<FrameCheck | null>(null)
  const [checkError, setCheckError] = useState("")
  const [preview, setPreview] = useState("")
  const [busy, setBusy] = useState(false)
  const [masking, setMasking] = useState(false)

  /*
    The mask hands back the blurred frame, which Go keeps in the cache folder;
    that file becomes the frame's image, so the one chosen first never enters
    the project. The blurred box stays for the annotator to tick, once every
    face and plate is covered.
  */
  const useBlurred = async (png: string) => {
    const path = await api.saveBlurredImage(png)
    onChange({ ...formRef.current, imagePath: path, blurred: false })
    setMasking(false)
    onNotice(
      "The blurred frame replaces the one chosen. Tick the box once every face and plate is covered."
    )
  }
  const formRef = useRef(form)
  formRef.current = form
  const set = (patch: Partial<FrameFormState>) => onChange({ ...form, ...patch })
  const setAnswer = (patch: Partial<FrameAnswer>) =>
    onChange({ ...form, answer: { ...form.answer, ...patch } })
  const setPlace = (patch: Partial<Place>) =>
    onChange({
      ...form,
      answer: { ...form.answer, place: { ...form.answer.place, ...patch } },
    })

  const clearReservedPlace = useCallback(() => {
    const f = formRef.current
    onChange({
      ...f,
      answer: { ...f.answer, place: placeForPrecision(f.answer.place, "") },
      municipalities: [],
      kmText: "",
      coordText: "",
      imagePath: "",
      blurred: false,
    })
    setPreview("")
    onNotice(RESERVED_NOTICE)
  }, [onChange, onNotice])

  // The place and the test-period flag, checked in Go as the form changes.
  const d = draft(form)
  const checkKey = JSON.stringify([
    d.frame_id,
    d.video_id,
    d.video?.url,
    d.video?.published_date,
    d.answer.recorded_date,
    d.answer.place,
  ])
  useEffect(() => {
    if (form.answer.place.precision === "") {
      setCheck(null)
      setCheckError("")
      return
    }
    let live = true
    const t = window.setTimeout(() => {
      api
        .checkFrame(draft(formRef.current))
        .then((c) => {
          if (!live) return
          setCheckError("")
          setCheck(c)
          if (c.reserved) clearReservedPlace()
        })
        .catch((e) => live && setCheckError(errorText(e)))
    }, 250)
    return () => {
      live = false
      window.clearTimeout(t)
    }
    // checkKey carries every field the check reads.
  }, [checkKey, clearReservedPlace])

  const placeOK = !!check?.place && !check.reserved
  const isNew = form.frameId === null
  /** Why the image cannot be taken in yet; empty once the place has passed. */
  const p = form.answer.place
  const noMunicipality =
    p.precision !== "" &&
    p.precision !== "unknown" &&
    form.municipalities.length === 0 &&
    p.lon === null
  const blocked = placeOK
    ? ""
    : p.precision === ""
      ? "Choose the precision of the place first."
      : noMunicipality
        ? p.precision === "stretch"
          ? "Choose below the municipalities the stretch crosses; without them the reserve cannot be checked."
          : "Choose the municipality, or paste the coordinates; without it the reserve cannot be checked."
        : check?.place_error
          ? sentence(check.place_error)
          : checkError || "Checking the place\u2026"

  // The saved image, or a preview of the chosen file read through Go.
  useEffect(() => {
    if (frame) {
      setPreview(imageURL(frame.image))
      return
    }
    if (!form.imagePath) {
      setPreview("")
      return
    }
    let live = true
    api
      .previewImage(form.imagePath)
      .then((u) => live && setPreview(u))
      .catch((e) => live && onError(errorText(e)))
    return () => {
      live = false
    }
  }, [frame, form.imagePath, onError])

  // A file dropped on the image area is taken as the frame, once the place
  // has passed the check.
  const dropRef = useRef<(path: string) => void>(() => {})
  dropRef.current = (path) => {
    if (!isNew) return
    if (placeOK) onChange({ ...formRef.current, imagePath: path, blurred: false })
    else onNotice(`The image was not taken in. ${blocked}`)
  }
  useEffect(() => {
    OnFileDrop((x, y, paths) => {
      const over = document.elementFromPoint(x, y)?.closest("[data-frame-drop]")
      if (over && paths[0]) dropRef.current(paths[0])
    }, true)
    return () => OnFileDropOff()
  }, [])

  const chooseImage = async () => {
    try {
      const path = await api.pickFrameImage()
      if (path) set({ imagePath: path, blurred: false })
    } catch (e) {
      onError(errorText(e))
    }
  }

  const hashCopy = async () => {
    try {
      const h = await api.hashVideoFile()
      if (h)
        set({
          newVideo: { ...form.newVideo, file_sha256: h.sha256, file_bytes: h.bytes },
        })
    } catch (e) {
      onError(errorText(e))
    }
  }

  /*
    A stretch's end named exactly as one open municipality adds it to the
    municipalities the stretch crosses. Nothing is added for a name that is
    no open municipality's, or several's; those are chosen in the list.
  */
  const addStretchEnd = async (name: string) => {
    if (fold(name).length < 3) return
    try {
      const r = await api.searchMunicipalities(name)
      const exact = r.matches.filter((m) => fold(m.name) === fold(name))
      const f = formRef.current
      if (exact.length !== 1 || f.municipalities.some((m) => m.code === exact[0].code))
        return
      onChange({ ...f, municipalities: [...f.municipalities, exact[0]] })
    } catch (e) {
      onError(errorText(e))
    }
  }

  const readCoordinates = (text: string) => {
    const t = text.trim()
    if (t === "") {
      onChange({
        ...form,
        coordText: "",
        answer: {
          ...form.answer,
          place: { ...form.answer.place, lon: null, lat: null },
        },
      })
      return
    }
    const r = parseLocation(t)
    if (!r.ok) {
      onChange({ ...form, coordText: text })
      return
    }
    onChange({
      ...form,
      coordText: text,
      answer: {
        ...form.answer,
        place: { ...form.answer.place, lon: r.lon, lat: r.lat },
      },
    })
  }

  const testPeriod = check?.test_period ?? null
  const alreadyAccepted =
    !!frame && frame.test_period.in_test && frame.test_period_accepted_at !== null
  const needsAcceptance = !!testPeriod?.in_test && !alreadyAccepted

  const save = async (next: boolean) => {
    setBusy(true)
    try {
      const saved = await api.saveFrame(draft(form))
      onSaved(saved, next)
    } catch (e) {
      const text = errorText(e)
      if (isNew && text.startsWith("this place is in a reserved municipality"))
        clearReservedPlace()
      else onError(text)
    } finally {
      setBusy(false)
    }
  }

  const video = form.videoId !== null ? videos.find((v) => v.id === form.videoId) : null
  const place = form.answer.place
  const dateBad = form.dateText.trim() !== "" && normalizeDate(form.dateText) === null
  const timeBad = form.timeText.trim() !== "" && normalizeTime(form.timeText) === null
  const offsetBad =
    form.offsetText.trim() !== "" && parseOffset(form.offsetText) === null
  const coordBad = form.coordText.trim() !== "" && !parseLocation(form.coordText).ok
  const missing = missingForSave(draft(form), { isNew, placeOK, needsAcceptance })
  const canSave = !busy && missing.length === 0

  return (
    <div className="grid min-h-0 flex-1 grid-cols-2">
      {/* where the frame is from */}
      <div className="panel-scroll min-h-0 overflow-y-auto border-r border-border">
        <Section title="Video">
          {isNew ? (
            <>
              <Field label="Video">
                <select
                  className={inputClass}
                  value={form.videoId ?? ""}
                  onChange={(e) =>
                    set({
                      videoId: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                >
                  <option value="">A video not in the project yet</option>
                  {videos.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.url}
                    </option>
                  ))}
                </select>
              </Field>
              {form.videoId === null && (
                <>
                  <Field label="Address of the video">
                    <input
                      className={inputClass}
                      placeholder="https://youtu.be/…"
                      value={form.newVideo.url}
                      onChange={(e) =>
                        set({ newVideo: { ...form.newVideo, url: e.target.value } })
                      }
                      onBlur={() =>
                        void api.videoPlatform(form.newVideo.url).then((p) => {
                          if (p && !formRef.current.newVideo.platform)
                            onChange({
                              ...formRef.current,
                              newVideo: { ...formRef.current.newVideo, platform: p },
                            })
                        })
                      }
                    />
                  </Field>
                  <Choices
                    label="Platform"
                    options={lists.platforms}
                    value={form.newVideo.platform}
                    onChange={(p) =>
                      set({ newVideo: { ...form.newVideo, platform: p } })
                    }
                  />
                  <div className="grid grid-cols-2 gap-3">
                    <Field
                      label="Publication date as shown"
                      hint="As the page writes it."
                    >
                      <input
                        className={inputClass}
                        placeholder="Apr 25, 2026"
                        value={form.newVideo.published_as_shown}
                        onChange={(e) =>
                          set({
                            newVideo: {
                              ...form.newVideo,
                              published_as_shown: e.target.value,
                            },
                          })
                        }
                      />
                    </Field>
                    <Field
                      label="Publication date"
                      hint="2026-04-25, 25/04/2026 or unknown."
                    >
                      <input
                        className={cn(
                          inputClass,
                          form.publishedText.trim() !== "" &&
                            normalizeDate(form.publishedText) === null &&
                            "border-warning"
                        )}
                        value={form.publishedText}
                        onChange={(e) => set({ publishedText: e.target.value })}
                      />
                    </Field>
                  </div>
                  <div className="flex items-center gap-2">
                    <Button size="dense" onClick={() => void hashCopy()}>
                      Saved copy…
                    </Button>
                    <span className="telemetry min-w-0 truncate text-meta text-muted-foreground">
                      {form.newVideo.file_sha256
                        ? `SHA-256 ${form.newVideo.file_sha256.slice(0, 16)}…`
                        : "no saved copy; only its hash is kept"}
                    </span>
                  </div>
                  <p className="text-meta text-muted-foreground">
                    No uploader name, no names of people and no transcribed speech are
                    recorded, here or in any note.
                  </p>
                </>
              )}
            </>
          ) : (
            video && (
              <p className="text-label text-foreground">
                <span className="select-text">{video.url}</span>
                <span className="block text-meta text-muted-foreground">
                  {video.platform}, published{" "}
                  {video.published_as_shown || video.published_date}
                </span>
              </p>
            )
          )}
          <Field label="Time in the video" hint="1:23 or 1:02:03.">
            <input
              className={cn(inputClass, "w-32", offsetBad && "border-warning")}
              value={form.offsetText}
              disabled={!isNew}
              onChange={(e) => set({ offsetText: e.target.value })}
            />
          </Field>
        </Section>

        <Section title="Place">
          <Choices
            label="Precision of the place"
            options={lists.precisions}
            value={place.precision}
            onChange={(p) =>
              onChange({
                ...form,
                answer: {
                  ...form.answer,
                  place: placeForPrecision(place, p as Precision | ""),
                },
                kmText: p === "exact_km" ? form.kmText : "",
                coordText: p === "exact_km" ? form.coordText : "",
              })
            }
          />
          {place.precision === "unknown" && (
            <p className="flex items-start gap-2 text-label text-warning">
              <Warning className="mt-px size-3.5 shrink-0" />A frame needs the
              municipality it was filmed in: without it the reserve cannot be checked,
              so the frame is not kept.
            </p>
          )}
          {place.precision === "exact_km" && (
            <>
              <div className="grid grid-cols-[11rem_1fr] gap-3">
                <Field label="Km as the video gives it">
                  <input
                    className={inputClass}
                    inputMode="decimal"
                    value={form.kmText}
                    onChange={(e) => {
                      const t = e.target.value
                      onChange({
                        ...form,
                        kmText: t,
                        answer: {
                          ...form.answer,
                          place: {
                            ...place,
                            km_reference: t.trim() === "" ? "" : place.km_reference,
                          },
                        },
                      })
                    }}
                  />
                </Field>
                {form.kmText.trim() !== "" && (
                  <Choices
                    label="Counted"
                    options={lists.km_references}
                    value={place.km_reference}
                    onChange={(r) => setPlace({ km_reference: r })}
                  />
                )}
              </div>
              <Field
                label="Coordinates (optional)"
                hint="Only for a place known within a km; pasted from Google Maps as lat, lon."
              >
                <input
                  className={cn(inputClass, coordBad && "border-warning")}
                  value={form.coordText}
                  onChange={(e) => readCoordinates(e.target.value)}
                />
              </Field>
            </>
          )}
          {place.precision === "stretch" && (
            <div className="grid grid-cols-2 gap-3">
              <Field label="From">
                <input
                  className={inputClass}
                  placeholder="Uruará"
                  value={place.stretch_from}
                  onChange={(e) => setPlace({ stretch_from: e.target.value })}
                  onBlur={(e) => void addStretchEnd(e.target.value)}
                />
              </Field>
              <Field label="To">
                <input
                  className={inputClass}
                  placeholder="Medicilândia"
                  value={place.stretch_to}
                  onChange={(e) => setPlace({ stretch_to: e.target.value })}
                  onBlur={(e) => void addStretchEnd(e.target.value)}
                />
              </Field>
            </div>
          )}
          {place.precision !== "" && place.precision !== "unknown" && (
            <ChoiceGroup
              label={
                place.precision === "stretch"
                  ? "Municipalities the stretch crosses"
                  : "Municipality"
              }
              hint={
                place.lon !== null
                  ? "Found from the coordinates; choose one only to check them."
                  : undefined
              }
            >
              <MunicipalityPicker
                chosen={form.municipalities}
                onChange={(m) => set({ municipalities: m })}
                onReserved={clearReservedPlace}
              />
            </ChoiceGroup>
          )}
          {checkError && (
            <p className="text-label text-destructive-quiet">{checkError}</p>
          )}
          {check &&
            !check.reserved &&
            check.place_error &&
            place.precision !== "unknown" && (
              <p className="text-label text-warning">{blocked}</p>
            )}
          {placeOK && check?.place && (
            <p className="flex items-start gap-2 text-label text-foreground">
              <Check className="mt-px size-3.5 shrink-0 text-success" />
              <span>
                {check.place.outside_boundaries
                  ? "Outside the municipalities of the boundary file, so outside the reserve"
                  : (check.place.found ?? [])
                      .map((m) => `${m.name} (${m.state})`)
                      .join(", ")}
                {check.place.road_km !== null &&
                  check.place.road_distance_km !== null && (
                    <span className="text-muted-foreground">
                      {" "}
                      · road km{" "}
                      <span className="telemetry">
                        {formatNumber(check.place.road_km, 1)}
                      </span>
                      ,{" "}
                      <span className="telemetry">
                        {formatNumber(check.place.road_distance_km, 1)} km
                      </span>{" "}
                      from the road line
                    </span>
                  )}
              </span>
            </p>
          )}
        </Section>

        <Section title="Image">
          <div
            data-frame-drop
            style={DROP_TARGET}
            className={cn(
              "flex min-h-48 items-center justify-center overflow-hidden rounded-md border border-dashed border-line/50 bg-sunk",
              isNew && !placeOK && "opacity-60"
            )}
          >
            {preview ? (
              <button
                type="button"
                onClick={() => onOpenWorkspace(preview)}
                title="Open the image workspace"
                aria-label="Open the image workspace"
                className="group relative block h-full w-full cursor-zoom-in focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none"
              >
                <img
                  src={preview}
                  alt="The frame"
                  className="max-h-[360px] w-full object-contain"
                />
                <span className="pointer-events-none absolute inset-0 flex items-start justify-end p-2 opacity-0 transition-opacity group-hover:bg-black/10 group-hover:opacity-100 group-focus-visible:opacity-100">
                  <span className="rounded-sm border border-border bg-panel/95 p-1.5 text-foreground shadow">
                    <ImageSquare className="size-3.5" />
                  </span>
                </span>
              </button>
            ) : (
              <p className="max-w-[300px] px-4 text-center text-label text-muted-foreground">
                {isNew && !placeOK
                  ? `The image is taken in once the place passes the reserve check. ${blocked}`
                  : "Drop the frame here or choose it. Blur faces and plates before: only the blurred image is kept."}
              </p>
            )}
          </div>
          {isNew && (
            <div className="flex flex-wrap items-center gap-3">
              <Button disabled={!placeOK} onClick={() => void chooseImage()}>
                Choose image…
              </Button>
              <Button
                disabled={!placeOK || !form.imagePath || !preview}
                onClick={() => setMasking(true)}
                title="Drag rectangles over faces and plates to blur them"
              >
                Blur faces and plates…
              </Button>
              <label className="flex items-center gap-2 text-label text-foreground">
                <input
                  type="checkbox"
                  checked={form.blurred}
                  disabled={!form.imagePath}
                  onChange={(e) => set({ blurred: e.target.checked })}
                />
                Faces and plates in this image are blurred
              </label>
            </div>
          )}
          {frame && (
            <p
              className="telemetry text-meta text-muted-foreground"
              title={frame.image.path}
            >
              {frame.image.path} · SHA-256 {frame.image.sha256.slice(0, 16)}…
            </p>
          )}
        </Section>
      </div>

      {/* what the frame shows */}
      <div className="flex min-h-0 flex-col">
        <div className="panel-scroll min-h-0 flex-1 overflow-y-auto">
          <Section title="Site">
            <Field
              label="Same site as"
              hint="The same physical place on the road, so its frames form one sequence."
            >
              <select
                className={inputClass}
                value={form.siteId ?? ""}
                onChange={(e) =>
                  set({ siteId: e.target.value === "" ? null : Number(e.target.value) })
                }
              >
                <option value="">A new site</option>
                {sites.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.label} ({s.frames} {s.frames === 1 ? "frame" : "frames"})
                  </option>
                ))}
              </select>
            </Field>
            {form.siteId === null && (
              <Field
                label="Name of the new site"
                hint="A place, never a person: “stream crossing at Vila Alvorada”."
              >
                <input
                  className={inputClass}
                  value={form.newSiteLabel}
                  onChange={(e) => set({ newSiteLabel: e.target.value })}
                />
              </Field>
            )}
          </Section>

          <Section title="Recording">
            <div className="grid grid-cols-2 gap-3">
              <Field label="Date" hint="2026-04-16, 16/04/2026 or unknown.">
                <input
                  className={cn(inputClass, dateBad && "border-warning")}
                  value={form.dateText}
                  onChange={(e) => set({ dateText: e.target.value })}
                />
              </Field>
              <Field label="Time" hint="19:00, 7:00 PM, 19h or unknown.">
                <input
                  className={cn(inputClass, timeBad && "border-warning")}
                  value={form.timeText}
                  onChange={(e) => set({ timeText: e.target.value })}
                />
              </Field>
            </div>
            <div className="flex gap-2">
              <Button size="dense" onClick={() => set({ dateText: UNKNOWN })}>
                Date unknown
              </Button>
              <Button size="dense" onClick={() => set({ timeText: UNKNOWN })}>
                Time unknown
              </Button>
            </div>
            <Choices
              label="How the date is known"
              options={lists.date_sources}
              value={form.answer.date_source}
              onChange={(v) => setAnswer({ date_source: v })}
            />
          </Section>

          <Section title="Road">
            <Choices
              label="Mechanism"
              options={lists.mechanisms}
              value={form.answer.mechanism}
              onChange={(v) => setAnswer({ mechanism: v })}
            />
            <Choices
              label="Surface"
              options={lists.surfaces}
              value={form.answer.surface}
              onChange={(v) => setAnswer({ surface: v })}
            />
            <Choices
              label="Water standing in ruts"
              options={lists.standing_water}
              value={form.answer.standing_water}
              onChange={(v) => setAnswer({ standing_water: v })}
            />
            <Choices
              label="Rut depth, compared with the wheel"
              options={lists.rut_depths}
              value={form.answer.rut_depth}
              onChange={(v) => setAnswer({ rut_depth: v })}
            />
          </Section>

          <Section title="Vehicles">
            <Vehicles
              label="Stuck"
              options={lists.vehicles}
              list={form.answer.vehicles_stuck ?? []}
              onChange={(v) => setAnswer({ vehicles_stuck: v })}
            />
            <Vehicles
              label="Passing"
              options={lists.vehicles}
              grades={lists.difficulty}
              list={form.answer.vehicles_passing ?? []}
              onChange={(v) => setAnswer({ vehicles_passing: v })}
            />
            <ChoiceGroup
              label="Intervention"
              hint="Several allowed, such as towed while people push."
            >
              <div className="flex flex-wrap gap-1">
                {lists.interventions.map((o) => (
                  <ToggleChip
                    key={o.id}
                    on={(form.answer.interventions ?? []).includes(o.id)}
                    onToggle={() =>
                      setAnswer({
                        interventions: toggleIntervention(
                          form.answer.interventions ?? [],
                          o.id
                        ),
                      })
                    }
                  >
                    {o.label}
                  </ToggleChip>
                ))}
              </div>
            </ChoiceGroup>
            <Field
              label="Not visible"
              hint="What the frame does not show, such as the whole width of the road. No names of people."
            >
              <textarea
                className={cn(inputClass, "h-16 resize-none py-1.5")}
                value={form.answer.not_visible}
                onChange={(e) => setAnswer({ not_visible: e.target.value })}
              />
            </Field>
          </Section>

          <Section title="Observations">
            <Field
              label="What the video reports around this frame"
              hint="In your own words: a fall, a vehicle overturning, how the stretch looks or is described, how long it has been like this. No names of people; what someone says is told, not transcribed."
            >
              <textarea
                className={cn(inputClass, "h-28 resize-y py-1.5")}
                maxLength={4000}
                value={form.answer.observations ?? ""}
                onChange={(e) => setAnswer({ observations: e.target.value })}
              />
            </Field>
            <span className="telemetry self-end text-meta text-muted-foreground">
              {(form.answer.observations ?? "").length} / 4000
            </span>
          </Section>
        </div>

        <footer className="flex shrink-0 flex-col gap-2 border-t border-border px-4 py-3">
          {testPeriod?.in_test && (
            <div className="flex flex-col gap-1.5 rounded-sm border border-warning/40 bg-warning/10 px-3 py-2 text-label text-warning">
              <span className="flex items-start gap-2">
                <Warning className="mt-px size-3.5 shrink-0" />
                This frame falls in the years held out for the test: {testPeriod.reason}
                .
              </span>
              {alreadyAccepted ? (
                <span className="text-muted-foreground">
                  Kept with the flag on{" "}
                  {formatTime(frame?.test_period_accepted_at ?? "")}.
                </span>
              ) : (
                <label className="flex items-center gap-2 text-foreground">
                  <input
                    type="checkbox"
                    checked={form.acceptTestPeriod}
                    onChange={(e) => set({ acceptTestPeriod: e.target.checked })}
                  />
                  Keep it, flagged as a frame of the test years
                </label>
              )}
            </div>
          )}
          {testPeriod && !testPeriod.in_test && (
            <p className="text-meta text-muted-foreground">
              Out of the test: {testPeriod.reason}.
            </p>
          )}
          {missing.length > 0 && (
            <p className="text-label text-warning">
              To save, still needed: {missing.join("; ")}.
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            {frame && (
              <span className="mr-auto text-meta text-muted-foreground">
                Revision <span className="telemetry">{frame.revision}</span>, saved{" "}
                <span className="telemetry">{formatTime(frame.updated_at)}</span>
              </span>
            )}
            {isNew && (
              <Button disabled={!canSave} onClick={() => void save(true)}>
                Save and next frame
              </Button>
            )}
            {frame && (
              <Button
                disabled={busy}
                onClick={() => onNextFrom(frame)}
                title="A new frame with this frame's video, site, date and place"
              >
                New frame from this video
              </Button>
            )}
            <Button tone="primary" disabled={!canSave} onClick={() => void save(false)}>
              {isNew ? "Save frame" : "Save changes"}
            </Button>
          </div>
        </footer>
      </div>
      {masking && preview && (
        <BlurEditor
          src={preview}
          onApply={useBlurred}
          onClose={() => setMasking(false)}
        />
      )}
    </div>
  )
}
