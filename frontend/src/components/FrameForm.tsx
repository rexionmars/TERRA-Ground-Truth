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
  Video,
  VideoLists,
  VideoRow,
} from "@/lib/types"
import {
  emptyAnswer,
  emptyPlace,
  formatOffset,
  normalizeDate,
  normalizeTime,
  parseLocalKm,
  parseOffset,
  placeForPrecision,
  missingForSave,
  suggestPlacePrecision,
  suggestSiteLabel,
  UNKNOWN,
} from "@/lib/videoFrame"
import { ChoiceGroup, Choices } from "@/components/Choices"
import { FrameClimatePanel } from "@/components/FrameClimatePanel"
import type { Tool } from "@/components/segmentation/ToolRail"
import { FrameAnnotationPreview } from "@/components/segmentation/FrameAnnotationPreview"
import { Check, Warning } from "@/components/icons"
import {
  MunicipalityNameInput,
  MunicipalityPicker,
} from "@/components/MunicipalityPicker"
import { Button, cn, Field, inputClass, RequiredIndicator } from "@/components/ui"
import type { Instance } from "@/lib/annotations"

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
  const km = parseLocalKm(s.kmText)
  const place: Place = {
    ...s.answer.place,
    km,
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
    new_site_label:
      s.siteId === null
        ? s.newSiteLabel.trim() || suggestSiteLabel(place, s.municipalities)
        : "",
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

function Section({
  title,
  children,
  className,
}: {
  title: string
  children: ReactNode
  className?: string
}) {
  return (
    <section
      className={cn(
        "flex flex-col gap-2.5 border-b border-border px-3 py-3 last:border-b-0",
        className
      )}
    >
      <h3 className="text-label font-semibold text-foreground">{title}</h3>
      {children}
    </section>
  )
}

/** The video-frame form: what the frame is from, where, and what it shows. */
export function FrameForm({
  lists,
  videos,
  sites,
  kmZero,
  frame,
  form,
  onChange,
  onSaved,
  onNextFrom,
  onError,
  onNotice,
  onOpenWorkspace,
  annotationInstances,
  hiddenAnnotationClasses,
}: {
  lists: VideoLists
  videos: VideoRow[]
  sites: Site[]
  kmZero: number | null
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
  onOpenWorkspace: (src: string, tool?: Tool) => void
  /** the marks kept for this frame while the form is open */
  annotationInstances: Instance[]
  hiddenAnnotationClasses: ReadonlySet<string>
}) {
  const [check, setCheck] = useState<FrameCheck | null>(null)
  const [checkError, setCheckError] = useState("")
  const [preview, setPreview] = useState("")
  const [busy, setBusy] = useState(false)
  const [fromEndpointValid, setFromEndpointValid] = useState(
    form.answer.place.stretch_from.trim() === ""
  )
  const [toEndpointValid, setToEndpointValid] = useState(
    form.answer.place.stretch_to.trim() === ""
  )
  const formRef = useRef(form)
  const onChangeRef = useRef(onChange)
  const onErrorRef = useRef(onError)
  const contentRef = useRef<HTMLDivElement>(null)
  formRef.current = form
  onChangeRef.current = onChange
  onErrorRef.current = onError
  const set = (patch: Partial<FrameFormState>) => onChange({ ...form, ...patch })
  const setAnswer = (patch: Partial<FrameAnswer>) =>
    onChange({ ...form, answer: { ...form.answer, ...patch } })
  const setPlace = (patch: Partial<Place>) =>
    onChange({
      ...form,
      answer: { ...form.answer, place: { ...form.answer.place, ...patch } },
    })

  useEffect(() => {
    setFromEndpointValid(form.answer.place.stretch_from.trim() === "")
    setToEndpointValid(form.answer.place.stretch_to.trim() === "")
  }, [form.frameId, form.openedAt])

  const clearReservedPlace = useCallback(() => {
    const f = formRef.current
    onChange({
      ...f,
      municipalities: [],
      kmText: "",
      coordText: "",
      imagePath: "",
      blurred: false,
      answer: {
        ...f.answer,
        place: emptyPlace(),
        annotations: undefined,
      },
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
          const current = formRef.current
          if (
            c.place?.found?.length === 1 &&
            current.answer.place.precision === "exact_km" &&
            current.answer.place.km_reference === "from_altamira" &&
            current.answer.place.lon === null &&
            current.answer.place.lat === null &&
            parseLocalKm(current.kmText) !== null &&
            current.municipalities.length === 0
          )
            onChangeRef.current({ ...current, municipalities: c.place.found })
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
  const suggestedPrecision = suggestPlacePrecision(d.answer.place)
  const suggestedSite = suggestSiteLabel(d.answer.place, form.municipalities)
  const noMunicipality =
    p.precision !== "" &&
    p.precision !== "unknown" &&
    form.municipalities.length === 0 &&
    p.lon === null
  const blocked = placeOK
    ? ""
    : p.precision === ""
      ? "Choose the precision of the place first."
      : check?.place_error
        ? sentence(check.place_error)
        : noMunicipality
          ? p.precision === "stretch"
            ? "Choose below the municipalities the stretch crosses; without them the reserve cannot be checked."
            : "Choose the municipality, or paste the coordinates; without it the reserve cannot be checked."
          : checkError || "Checking the place\u2026"

  // The saved image, or a preview of the chosen file read through Go.
  useEffect(() => {
    if (frame && !form.imagePath) {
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
    if (placeOK) {
      const current = formRef.current
      onChange({
        ...current,
        imagePath: path,
        blurred: false,
        answer: { ...current.answer, annotations: undefined },
      })
    } else onNotice(`The image was not taken in. ${blocked}`)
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
      if (path) {
        const current = formRef.current
        onChange({
          ...current,
          imagePath: path,
          blurred: false,
          answer: { ...current.answer, annotations: undefined },
        })
      }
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
    Stretch endpoints can be entered before the annotator chooses stretch
    precision. Resolve them after a short pause, but only add exact matches
    once they describe municipalities crossed by a stretch.
  */
  const addStretchEnds = useCallback(async (names: string[]) => {
    if (formRef.current.answer.place.precision !== "stretch") return
    const queries = [
      ...new Set(
        names.map((name) => name.trim()).filter((name) => fold(name).length >= 3)
      ),
    ]
    if (queries.length === 0) return
    try {
      const resolved = await Promise.all(
        queries.map(async (name) => {
          const result = await api.searchMunicipalities(name)
          const exact = result.matches.filter((m) => fold(m.name) === fold(name))
          return exact.length === 1 ? { name, municipality: exact[0] } : null
        })
      )
      const current = formRef.current
      if (current.answer.place.precision !== "stretch") return
      const currentEnds = [
        fold(current.answer.place.stretch_from),
        fold(current.answer.place.stretch_to),
      ]
      const codes = new Set(current.municipalities.map((m) => m.code))
      const additions = resolved.flatMap((item) => {
        if (
          !item ||
          !currentEnds.includes(fold(item.name)) ||
          codes.has(item.municipality.code)
        )
          return []
        codes.add(item.municipality.code)
        return [item.municipality]
      })
      if (additions.length > 0)
        onChangeRef.current({
          ...current,
          municipalities: [...current.municipalities, ...additions],
        })
    } catch (e) {
      onErrorRef.current(errorText(e))
    }
  }, [])

  const selectStretchEnd = (
    field: "stretch_from" | "stretch_to",
    municipality: Municipality
  ) => {
    const current = formRef.current
    const place = current.answer.place
    const municipalities =
      place.precision === "stretch" &&
      !current.municipalities.some((item) => item.code === municipality.code)
        ? [...current.municipalities, municipality]
        : current.municipalities
    onChangeRef.current({
      ...current,
      answer: {
        ...current.answer,
        place: { ...place, [field]: municipality.name },
      },
      municipalities,
    })
  }

  useEffect(() => {
    const place = form.answer.place
    if (place.precision !== "stretch") return
    const timeout = window.setTimeout(
      () => void addStretchEnds([place.stretch_from, place.stretch_to]),
      250
    )
    return () => window.clearTimeout(timeout)
  }, [
    addStretchEnds,
    form.answer.place.precision,
    form.answer.place.stretch_from,
    form.answer.place.stretch_to,
  ])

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
  const kmBad = form.kmText.trim() !== "" && parseLocalKm(form.kmText) === null
  const missing = missingForSave(draft(form), { isNew, placeOK, needsAcceptance })
  const missingItem = (item: string) => missing.includes(item)
  const missingPlace = missingItem("a place that passes the reserve check")
  const missingPrecision = missingPlace && place.precision === ""
  const missingMunicipality =
    missingPlace && (noMunicipality || place.precision === "unknown")
  const missingImage = missingItem("the image")
  const missingBlur = missingItem("the mark that faces and plates are blurred")
  const missingAcceptance = missingItem(
    "confirmation of the test-period frame (Recording & environment section)"
  )
  const missingVehicleAssessment = missing.some(
    (item) =>
      item.includes("vehicle") || item.includes("stuck") || item.includes("passing")
  )
  const canSave = !busy && missing.length === 0 && fromEndpointValid && toEndpointValid
  const mechanismLabel =
    lists.mechanisms.find((option) => option.id === form.answer.mechanism)?.label ??
    "Not set"
  const surfaceLabel =
    lists.surfaces.find((option) => option.id === form.answer.surface)?.label ??
    "Not set"

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="grid min-h-0 flex-1 grid-cols-1 xl:grid-cols-[minmax(0,1.6fr)_minmax(21rem,0.8fr)]">
        <div className="panel-scroll min-h-0 overflow-y-auto">
          <Section title="Visual evidence" className="min-h-full">
            <div className="flex min-h-full min-w-0 flex-col gap-3">
              <div className="flex min-w-0 items-start justify-between gap-4">
                <div className="flex min-w-0 flex-col gap-3">
                  {isNew ? (
                    <>
                      <Field label="Video">
                        <select
                          className={inputClass}
                          value={form.videoId ?? ""}
                          onChange={(e) =>
                            set({
                              videoId:
                                e.target.value === "" ? null : Number(e.target.value),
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
                          <Field
                            label="Address of the video"
                            missing={missingItem("the address of the video")}
                          >
                            <input
                              className={inputClass}
                              placeholder="https://youtu.be/…"
                              value={form.newVideo.url}
                              onChange={(e) =>
                                set({
                                  newVideo: { ...form.newVideo, url: e.target.value },
                                })
                              }
                              onBlur={() =>
                                void api.videoPlatform(form.newVideo.url).then((p) => {
                                  if (p && !formRef.current.newVideo.platform)
                                    onChange({
                                      ...formRef.current,
                                      newVideo: {
                                        ...formRef.current.newVideo,
                                        platform: p,
                                      },
                                    })
                                })
                              }
                            />
                          </Field>
                          <Choices
                            label="Platform"
                            options={lists.platforms}
                            value={form.newVideo.platform}
                            missing={missingItem("the platform")}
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
                              missing={missingItem("the publication date")}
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
                          <details className="text-meta text-muted-foreground">
                            <summary className="cursor-pointer">
                              Recording privacy
                            </summary>
                            <p className="mt-1">
                              Do not include uploader or people&apos;s names, or
                              transcribe speech.
                            </p>
                          </details>
                        </>
                      )}
                    </>
                  ) : (
                    video && (
                      <div className="flex min-w-0 items-center justify-between gap-3">
                        <div className="min-w-0">
                          <p className="text-meta text-foreground">
                            {video.platform} · published{" "}
                            {video.published_as_shown || video.published_date}
                          </p>
                          <p className="telemetry truncate text-meta text-muted-foreground">
                            {video.url}
                          </p>
                        </div>
                        <div className="shrink-0 text-right">
                          <p className="eyebrow text-muted-foreground">VIDEO TIME</p>
                          <p className="telemetry text-label text-foreground">
                            {form.offsetText}
                          </p>
                        </div>
                      </div>
                    )
                  )}
                  {isNew && (
                    <Field
                      label="Time in the video"
                      missing={missingItem("the time in the video")}
                    >
                      <input
                        className={cn(
                          inputClass,
                          "w-32",
                          offsetBad && "border-warning"
                        )}
                        placeholder="1:23:45"
                        value={form.offsetText}
                        onChange={(e) => set({ offsetText: e.target.value })}
                      />
                    </Field>
                  )}
                </div>
              </div>
              <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-2">
                <div
                  data-frame-drop
                  style={{ ...DROP_TARGET, minHeight: "min(65vh, 560px)" }}
                  className={cn(
                    "flex min-h-80 flex-1 items-center justify-center overflow-hidden rounded-md",
                    isNew
                      ? "border border-dashed border-line/50 bg-sunk"
                      : "border border-line/40 bg-black/20",
                    isNew && missingImage && "border-warning/70",
                    isNew && !placeOK && "opacity-60"
                  )}
                >
                  {preview ? (
                    <FrameAnnotationPreview
                      src={preview}
                      instances={annotationInstances}
                      hidden={hiddenAnnotationClasses}
                      onOpen={() => onOpenWorkspace(preview)}
                    />
                  ) : (
                    <p className="max-w-[300px] px-4 text-center text-label text-muted-foreground">
                      {isNew && !placeOK
                        ? blocked
                        : "Drop or choose an image. Blur faces and plates before saving."}
                    </p>
                  )}
                </div>
                {(isNew || frame) && (
                  <div className="flex flex-wrap items-center gap-3">
                    {isNew && (
                      <>
                        <Button disabled={!placeOK} onClick={() => void chooseImage()}>
                          Choose image
                        </Button>
                        {missingImage && <RequiredIndicator />}
                      </>
                    )}
                    <Button
                      disabled={!preview || (isNew && (!placeOK || !form.imagePath))}
                      onClick={() => onOpenWorkspace(preview, "blur")}
                      title="Open the image workspace to blur faces and plates"
                    >
                      Blur faces & plates
                    </Button>
                    {(isNew || form.imagePath !== "") && (
                      <label className="flex items-center gap-2 text-label text-foreground">
                        <input
                          type="checkbox"
                          checked={form.blurred}
                          disabled={!form.imagePath}
                          onChange={(e) => set({ blurred: e.target.checked })}
                        />
                        Faces and plates blurred
                        {missingBlur && <RequiredIndicator />}
                      </label>
                    )}
                  </div>
                )}
                {frame && preview && (
                  <div className="flex items-center gap-3">
                    {form.imagePath ? (
                      <p className="text-meta text-muted-foreground">
                        A blurred image replacement is pending save.
                      </p>
                    ) : (
                      <p
                        className="telemetry min-w-0 truncate text-meta text-muted-foreground"
                        title={frame.image.path}
                      >
                        {frame.image.path} · SHA-256 {frame.image.sha256.slice(0, 16)}…
                      </p>
                    )}
                  </div>
                )}
                <div className="grid grid-cols-3 gap-2">
                  <div className="min-w-0 rounded-sm border border-line/30 bg-sunk px-2.5 py-2">
                    <p className="eyebrow text-muted-foreground">Recording</p>
                    <p className="mt-1 truncate text-label text-foreground">
                      {form.dateText.trim() || "Not set"} ·{" "}
                      {form.timeText.trim() || "Not set"}
                    </p>
                  </div>
                  <div className="min-w-0 rounded-sm border border-line/30 bg-sunk px-2.5 py-2">
                    <p className="eyebrow text-muted-foreground">Road</p>
                    <p className="mt-1 truncate text-label text-foreground">
                      {mechanismLabel} · {surfaceLabel}
                    </p>
                  </div>
                  <div className="min-w-0 rounded-sm border border-line/30 bg-sunk px-2.5 py-2">
                    <p className="eyebrow text-muted-foreground">Segments</p>
                    <p className="telemetry mt-1 text-label text-foreground">
                      {annotationInstances.length}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </Section>
        </div>

        <aside className="flex min-h-0 min-w-0 flex-col border-l border-border">
          <div ref={contentRef} className="panel-scroll min-h-0 flex-1 overflow-y-auto">
            <Section title="Geographic context">
              <div className="grid grid-cols-2 gap-3">
                <Field label="From">
                  <MunicipalityNameInput
                    label="From"
                    placeholder="Search a municipality"
                    value={place.stretch_from}
                    onChange={(name) => setPlace({ stretch_from: name })}
                    onSelect={(municipality) =>
                      selectStretchEnd("stretch_from", municipality)
                    }
                    onReserved={clearReservedPlace}
                    onValidityChange={setFromEndpointValid}
                  />
                </Field>
                <Field label="To">
                  <MunicipalityNameInput
                    label="To"
                    placeholder="Search a municipality"
                    value={place.stretch_to}
                    onChange={(name) => setPlace({ stretch_to: name })}
                    onSelect={(municipality) =>
                      selectStretchEnd("stretch_to", municipality)
                    }
                    onReserved={clearReservedPlace}
                    onValidityChange={setToEndpointValid}
                  />
                </Field>
              </div>
              <div className="grid grid-cols-[11rem_1fr] gap-3">
                <Field label="Video km">
                  <input
                    className={cn(inputClass, kmBad && "border-warning")}
                    placeholder="e.g. 124"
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
                    label="KM counted from"
                    options={lists.km_references}
                    value={place.km_reference}
                    onChange={(r) => setPlace({ km_reference: r })}
                  />
                )}
              </div>
              {kmBad && (
                <p className="text-label text-warning">The km is a number, e.g. 124.</p>
              )}
              {form.kmText.trim() !== "" && place.km_reference === "from_altamira" && (
                <details className="text-meta text-muted-foreground">
                  <summary className="cursor-pointer">
                    How this KM becomes a map point
                  </summary>
                  <p className="mt-1">
                    The project calibration in Files maps local km 0 to a road km. Its
                    default is 2484.4.
                  </p>
                </details>
              )}
              <Field label="Coordinates (optional)">
                <input
                  className={cn(inputClass, coordBad && "border-warning")}
                  placeholder="latitude, longitude"
                  value={form.coordText}
                  onChange={(e) => readCoordinates(e.target.value)}
                />
              </Field>
              <ChoiceGroup
                missing={missingMunicipality}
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
              <Choices
                label="Place precision"
                options={lists.precisions}
                value={place.precision}
                missing={missingPrecision}
                onChange={(p) =>
                  onChange({
                    ...form,
                    answer: {
                      ...form.answer,
                      place: placeForPrecision(place, p as Precision | ""),
                    },
                  })
                }
              />
              {suggestedPrecision !== "unknown" &&
                suggestedPrecision !== place.precision && (
                  <p className="text-meta text-muted-foreground">
                    <span className="eyebrow mr-1">INFERRED</span>
                    Suggested:{" "}
                    {lists.precisions.find((o) => o.id === suggestedPrecision)?.label ??
                      suggestedPrecision}{" "}
                    <button
                      type="button"
                      className="underline decoration-muted-foreground/50 underline-offset-2 hover:text-foreground"
                      onClick={() =>
                        onChange({
                          ...form,
                          answer: {
                            ...form.answer,
                            place: placeForPrecision(place, suggestedPrecision),
                          },
                        })
                      }
                    >
                      Use
                    </button>
                  </p>
                )}
              {place.precision === "unknown" && (
                <p className="flex items-start gap-2 text-label text-warning">
                  <Warning className="mt-px size-3.5 shrink-0" />
                  Choose a municipality before saving so the reserve can be checked.
                </p>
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
                      ? "Outside mapped municipalities · outside reserve"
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
                          ·{" "}
                          <span className="telemetry">
                            {formatNumber(check.place.road_distance_km, 1)} km
                          </span>{" "}
                          from road line
                        </span>
                      )}
                  </span>
                </p>
              )}
              <div className="border-t border-border pt-3">
                <Field
                  label="Same site as"
                  hint="Frames at the same physical place share a site."
                >
                  <select
                    className={inputClass}
                    value={form.siteId ?? ""}
                    onChange={(e) =>
                      set({
                        siteId: e.target.value === "" ? null : Number(e.target.value),
                      })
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
                    label="Label of the new site"
                    missing={missingItem("the site")}
                    hint={`Never use a person's name. ${
                      suggestedSite
                        ? `Leave blank to use “${suggestedSite}”.`
                        : "For example “stream crossing at Vila Alvorada”."
                    }`}
                  >
                    <input
                      className={inputClass}
                      placeholder={suggestedSite}
                      value={form.newSiteLabel}
                      onChange={(e) => set({ newSiteLabel: e.target.value })}
                    />
                  </Field>
                )}
                {form.siteId === null &&
                  sites.some((s) => s.label === suggestedSite) && (
                    <p className="text-meta text-muted-foreground">
                      “{suggestedSite}” already exists; select it above to reuse it.
                    </p>
                  )}
              </div>
            </Section>

            <Section title="Recording & environment">
              {testPeriod?.in_test && (
                <div className="rounded-sm border border-warning/30 bg-warning/5 px-3 py-2">
                  <p className="text-meta text-foreground">
                    <span className="mr-1.5 font-semibold text-warning">
                      Test period
                    </span>
                    {testPeriod.reason}.
                  </p>
                  {alreadyAccepted ? (
                    <p className="mt-1 text-meta text-muted-foreground">
                      Kept with test flag ·{" "}
                      {formatTime(frame?.test_period_accepted_at ?? "")}
                    </p>
                  ) : (
                    <label className="mt-2 flex items-center justify-between gap-2 text-meta text-foreground">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={form.acceptTestPeriod}
                          onChange={(e) => set({ acceptTestPeriod: e.target.checked })}
                        />
                        Keep in test set
                      </span>
                      {missingAcceptance && <RequiredIndicator />}
                    </label>
                  )}
                </div>
              )}
              {testPeriod && !testPeriod.in_test && (
                <p className="text-meta text-muted-foreground">
                  Outside test years · {testPeriod.reason}.
                </p>
              )}
              <div>
                <p className="eyebrow mb-2 text-muted-foreground">OBSERVED</p>
                <div className="grid grid-cols-2 gap-3">
                  <Field label="Date" missing={missingItem("the recording date")}>
                    <div className="flex min-w-0 items-center gap-2">
                      <input
                        className={cn(
                          inputClass,
                          "min-w-0 flex-1",
                          dateBad && "border-warning"
                        )}
                        placeholder="e.g. 2026-04-16"
                        value={form.dateText}
                        onChange={(e) => set({ dateText: e.target.value })}
                      />
                      <button
                        type="button"
                        aria-pressed={form.dateText === UNKNOWN}
                        className={cn(
                          "shrink-0 text-meta underline-offset-2 hover:underline",
                          form.dateText === UNKNOWN
                            ? "text-accent-quiet"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                        onClick={() =>
                          set({ dateText: form.dateText === UNKNOWN ? "" : UNKNOWN })
                        }
                      >
                        Unknown
                      </button>
                    </div>
                  </Field>
                  <Field label="Time" missing={missingItem("the recording time")}>
                    <div className="flex min-w-0 items-center gap-2">
                      <input
                        className={cn(
                          inputClass,
                          "min-w-0 flex-1",
                          timeBad && "border-warning"
                        )}
                        placeholder="e.g. 19:00"
                        value={form.timeText}
                        onChange={(e) => set({ timeText: e.target.value })}
                      />
                      <button
                        type="button"
                        aria-pressed={form.timeText === UNKNOWN}
                        className={cn(
                          "shrink-0 text-meta underline-offset-2 hover:underline",
                          form.timeText === UNKNOWN
                            ? "text-accent-quiet"
                            : "text-muted-foreground hover:text-foreground"
                        )}
                        onClick={() =>
                          set({ timeText: form.timeText === UNKNOWN ? "" : UNKNOWN })
                        }
                      >
                        Unknown
                      </button>
                    </div>
                  </Field>
                </div>
                <Choices
                  label="How the date is known"
                  options={lists.date_sources}
                  value={form.answer.date_source}
                  missing={missingItem("how the date is known")}
                  onChange={(v) => setAnswer({ date_source: v })}
                />
              </div>
              <div className="border-t border-border pt-3">
                <p className="eyebrow mb-2 text-muted-foreground">EXTERNAL DATA</p>
                <FrameClimatePanel frame={frame} kmZero={kmZero} />
              </div>
            </Section>

            <Section title="Road conditions">
              <div className="grid grid-cols-2 gap-x-3 gap-y-2.5">
                <Choices
                  label="Mechanism"
                  options={lists.mechanisms}
                  value={form.answer.mechanism}
                  missing={missingItem("the mechanism")}
                  onChange={(v) => setAnswer({ mechanism: v })}
                />
                <Choices
                  label="Surface"
                  options={lists.surfaces}
                  value={form.answer.surface}
                  missing={missingItem("the surface")}
                  onChange={(v) => setAnswer({ surface: v })}
                />
                <Choices
                  label="Standing water in ruts"
                  options={lists.standing_water}
                  value={form.answer.standing_water}
                  missing={missingItem("water standing in ruts")}
                  onChange={(v) => setAnswer({ standing_water: v })}
                />
                <Choices
                  label="Rut depth vs. wheel"
                  options={lists.rut_depths}
                  value={form.answer.rut_depth}
                  missing={missingItem("the rut depth")}
                  onChange={(v) => setAnswer({ rut_depth: v })}
                />
              </div>
              <Field label="Not visible">
                <textarea
                  className={cn(inputClass, "h-16 resize-none py-1.5")}
                  placeholder="e.g. the far edge of the road"
                  value={form.answer.not_visible}
                  onChange={(e) => setAnswer({ not_visible: e.target.value })}
                />
              </Field>
              <Field
                label="Observations"
                hint="Describe reported events or conditions; no names or verbatim speech."
              >
                <textarea
                  className={cn(inputClass, "h-28 resize-y py-1.5")}
                  placeholder="Describe what the video reports around this frame."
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
        </aside>
      </div>

      <footer className="flex shrink-0 flex-col gap-2 border-t border-border px-4 py-3">
        {missingVehicleAssessment && (
          <p className="self-end text-right text-meta text-warning">
            Complete the marked vehicle fields in the image workspace to save.
          </p>
        )}
        <div className="flex items-center justify-end gap-2">
          {frame && (
            <span className="mr-auto text-meta text-muted-foreground">
              Rev. <span className="telemetry">{frame.revision}</span> · saved{" "}
              <span className="telemetry">{formatTime(frame.updated_at)}</span>
            </span>
          )}
          {(isNew || frame) && (
            <details
              className="relative"
              onClick={(event) => {
                if (event.target instanceof HTMLButtonElement)
                  event.currentTarget.open = false
              }}
            >
              <summary
                aria-label="More frame actions"
                title="More frame actions"
                className="flex h-8 cursor-pointer list-none items-center rounded-sm border border-line/40 bg-control px-3 text-meta text-muted-foreground hover:bg-hover hover:text-foreground focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none [&::-webkit-details-marker]:hidden"
              >
                More
              </summary>
              <div className="absolute right-0 bottom-full z-10 mb-1 flex min-w-44 flex-col rounded-sm border border-border bg-panel p-1 shadow-lg">
                {isNew && (
                  <button
                    type="button"
                    disabled={!canSave}
                    title="Save this frame and open a blank form for the next one"
                    className="rounded-sm px-2 py-1.5 text-left text-label text-foreground hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
                    onClick={() => void save(true)}
                  >
                    Save and next
                  </button>
                )}
                {frame && (
                  <button
                    type="button"
                    disabled={busy}
                    title="Start a new frame with this video, site, date and place"
                    className="rounded-sm px-2 py-1.5 text-left text-label text-foreground hover:bg-hover focus-visible:ring-1 focus-visible:ring-ring focus-visible:outline-none disabled:opacity-60"
                    onClick={() => onNextFrom(frame)}
                  >
                    New frame from video
                  </button>
                )}
              </div>
            </details>
          )}
          <Button tone="primary" disabled={!canSave} onClick={() => void save(false)}>
            {isNew ? "Save frame" : "Save changes"}
          </Button>
        </div>
      </footer>
    </div>
  )
}
