/*
  The frame form without React: reading the time and dates as videos write
  them, and checking the fields a draft still needs. Go owns the save rules;
  vehicle assessments live on segmented instances.
*/
import type {
  Frame,
  FrameAnswer,
  FrameDraft,
  Municipality,
  Place,
  Site,
  VehicleCount,
} from "./types"
import { isVehicleClassKey } from "@/lib/taxonomy"
import { isTowAllowed } from "@/lib/annotations"

export const UNKNOWN = "unknown"
export const CANNOT_TELL = "cannot_tell"

/** "83", "1:23" or "1:02:03" as seconds; null when it is none of those. */
export function parseOffset(text: string): number | null {
  const t = text.trim()
  if (!/^\d+(:\d{1,2}){0,2}$/.test(t)) return null
  const parts = t.split(":").map(Number)
  if (parts.slice(1).some((p) => p > 59)) return null
  return parts.reduce((acc, p) => acc * 60 + p, 0)
}

/** Seconds as the video player shows them: 1:23, or 1:02:03 past an hour. */
export function formatOffset(seconds: number): string {
  const h = Math.floor(seconds / 3600)
  const m = Math.floor((seconds % 3600) / 60)
  const s = seconds % 60
  const two = (n: number) => String(n).padStart(2, "0")
  return h > 0 ? `${h}:${two(m)}:${two(s)}` : `${m}:${two(s)}`
}

function validDate(y: number, m: number, d: number): boolean {
  const dt = new Date(Date.UTC(y, m - 1, d))
  return (
    dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d
  )
}

/**
 * A date as YYYY-MM-DD, read from ISO or from the day-first forms Brazilian
 * titles use (16/04/2026, 15/04/26); "unknown" stays as it is. Null when the
 * text is not a date that exists.
 */
export function normalizeDate(text: string): string | null {
  const t = text.trim().toLowerCase()
  if (t === UNKNOWN) return UNKNOWN
  let y: number, m: number, d: number
  let match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(t)
  if (match) {
    ;[y, m, d] = [Number(match[1]), Number(match[2]), Number(match[3])]
  } else if ((match = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(t))) {
    ;[d, m, y] = [Number(match[1]), Number(match[2]), Number(match[3])]
    if (y < 100) y += 2000
  } else {
    return null
  }
  if (!validDate(y, m, d)) return null
  const two = (n: number) => String(n).padStart(2, "0")
  return `${y}-${two(m)}-${two(d)}`
}

/**
 * A time as HH:MM, read from 19:00, 7:00 PM, 19h or 19h30; "unknown" stays.
 * Null when the text is not a time of day.
 */
export function normalizeTime(text: string): string | null {
  const t = text.trim().toLowerCase().replace(/\s+/g, " ")
  if (t === UNKNOWN) return UNKNOWN
  const match = /^(\d{1,2})(?:[:h](\d{2})?)?(?: ?(am|pm))?$/.exec(t)
  if (!match || (!match[2] && !match[3] && !t.includes("h"))) return null
  let h = Number(match[1])
  const m = match[2] ? Number(match[2]) : 0
  if (match[3]) {
    if (h < 1 || h > 12) return null
    h = (h % 12) + (match[3] === "pm" ? 12 : 0)
  }
  if (h > 23 || m > 59) return null
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`
}

/**
 * A km typed as 2484.4, 2.484,4 or 2,484.4: the last mark is the decimal one
 * and the other groups thousands. Null when the text is not a number.
 */
export function parseLocalKm(text: string): number | null {
  const t = text.trim().replace(/\s/g, "")
  if (t === "") return null
  const comma = t.lastIndexOf(",")
  const dot = t.lastIndexOf(".")
  let normalized = t
  if (comma > dot) normalized = t.replace(/\./g, "").replace(",", ".")
  else if (dot > comma) normalized = t.replace(/,/g, "")
  const n = Number(normalized)
  return Number.isFinite(n) ? n : null
}

export function emptyPlace(): Place {
  return {
    precision: "",
    km: null,
    km_reference: "",
    stretch_from: "",
    stretch_to: "",
    lon: null,
    lat: null,
    municipalities: [],
  }
}

export function emptyAnswer(): FrameAnswer {
  return {
    recorded_date: "",
    recorded_time: "",
    date_source: "",
    place: emptyPlace(),
    mechanism: "",
    surface: "",
    standing_water: "",
    rut_depth: "",
    vehicles_stuck: [],
    vehicles_passing: [],
    interventions: [],
    not_visible: "",
    observations: "",
  }
}

/** Marks or unmarks a grade of difficulty of a kind of vehicle passing. */
export function toggleGrade(
  list: VehicleCount[],
  kind: string,
  grade: string
): VehicleCount[] {
  return list.map((v) => {
    if (v.kind !== kind) return v
    const grades = v.difficulty ?? []
    return {
      ...v,
      difficulty: grades.some((g) => g.grade === grade)
        ? grades.filter((g) => g.grade !== grade)
        : [...grades, { grade, count: null }],
    }
  })
}

/** Sets how many of a kind passed at a grade; empty text clears the count. */
export function setGradeCount(
  list: VehicleCount[],
  kind: string,
  grade: string,
  text: string
): VehicleCount[] {
  const t = text.trim()
  const n = t === "" ? null : Number(t)
  const count = n !== null && Number.isInteger(n) && n > 0 ? n : null
  return list.map((v) =>
    v.kind === kind
      ? {
          ...v,
          difficulty: (v.difficulty ?? []).map((g) =>
            g.grade === grade ? { ...g, count } : g
          ),
        }
      : v
  )
}

/**
 * What a draft still lacks before it can be saved, in the order of the form,
 * so the form can say it instead of leaving the button grey. Go checks the
 * same and more when the frame is saved.
 */
export function missingForSave(
  d: FrameDraft,
  s: { isNew: boolean; placeOK: boolean; needsAcceptance: boolean }
): string[] {
  const out: string[] = []
  const a = d.answer
  const isDate = (t: string) => normalizeDate(t) === t
  const isTime = (t: string) => normalizeTime(t) === t
  if (s.isNew) {
    if (d.video_id === null) {
      if (!d.video?.url.trim()) out.push("the address of the video")
      if (!d.video?.platform) out.push("the platform")
      if (!isDate(d.video?.published_date ?? "")) out.push("the publication date")
    }
    if (d.offset_s < 0) out.push("the time in the video")
  }
  if (!s.placeOK) out.push("a place that passes the reserve check")
  if (s.isNew && !d.image_path) out.push("the image")
  else if (d.image_path && !d.blurred)
    out.push("the mark that faces and plates are blurred")
  if (d.site_id === null && !d.new_site_label.trim()) out.push("the site")
  if (!isDate(a.recorded_date)) out.push("the recording date")
  if (!isTime(a.recorded_time)) out.push("the recording time")
  if (!a.date_source) out.push("how the date is known")
  if (!a.mechanism) out.push("the mechanism")
  if (!a.surface) out.push("the surface")
  if (!a.standing_water) out.push("water standing in ruts")
  if (!a.rut_depth) out.push("the rut depth")
  if ((a.annotations?.version ?? 0) >= 2 && a.annotations) {
    const annotations = a.annotations
    const vehicles = annotations.instances.filter((instance) =>
      isVehicleClassKey(instance.classKey)
    )
    if (vehicles.some((instance) => !instance.vehicleStatus))
      out.push("the status of each segmented vehicle (right-click it)")
    if (
      vehicles.some(
        (instance) => instance.vehicleStatus === "passing" && !instance.difficulty
      )
    )
      out.push("how each passing vehicle got through")
    if (
      vehicles.some(
        (instance) =>
          instance.vehicleStatus === "stuck" &&
          (instance.interventions ?? []).length === 0 &&
          !(annotations.version >= 3 && instance.recoveryVehicleId !== undefined)
      )
    )
      out.push("how each stuck vehicle was freed")
    if (annotations.version >= 3) {
      for (const target of vehicles) {
        if (target.recoveryVehicleId === undefined) continue
        if (target.vehicleStatus !== "stuck") {
          out.push(`a stuck outcome for linked recovery target #${target.id}`)
          continue
        }
        const source = annotations.instances.find(
          (instance) => instance.id === target.recoveryVehicleId
        )
        if (!source || source.id === target.id || !isVehicleClassKey(source.classKey)) {
          out.push(`a valid pulling vehicle for instance #${target.id}`)
          continue
        }
        if (!isTowAllowed(source.classKey, target.classKey))
          out.push("a vehicle that can pull the selected loaded truck")
      }
    }
  }
  if (s.needsAcceptance && !d.accept_test_period)
    out.push("confirmation of the test-period frame (Recording & environment section)")
  return out
}

/**
 * Marks or unmarks an intervention. "None" and "Cannot tell" stand alone:
 * choosing one clears the others, and choosing any other clears them.
 */
export function toggleIntervention(list: string[], id: string): string[] {
  if (list.includes(id)) return list.filter((x) => x !== id)
  if (id === "none" || id === CANNOT_TELL) return [id]
  return [...list.filter((x) => x !== "none" && x !== CANNOT_TELL), id]
}

/**
 * Marks or unmarks a kind of vehicle. "Cannot tell" stands alone: choosing it
 * clears the kinds, and choosing a kind clears it.
 */
export function toggleVehicle(list: VehicleCount[], kind: string): VehicleCount[] {
  if (list.some((v) => v.kind === kind)) return list.filter((v) => v.kind !== kind)
  if (kind === CANNOT_TELL) return [{ kind, count: null }]
  return [...list.filter((v) => v.kind !== CANNOT_TELL), { kind, count: null }]
}

/** Sets how many of a marked kind were counted; empty text clears the count. */
export function setVehicleCount(
  list: VehicleCount[],
  kind: string,
  text: string
): VehicleCount[] {
  const t = text.trim()
  const n = t === "" ? null : Number(t)
  return list.map((v) =>
    v.kind === kind
      ? { ...v, count: n !== null && Number.isInteger(n) && n > 0 ? n : null }
      : v
  )
}

/**
 * A place keeps every field when the precision class changes, so the form
 * never loses what the annotator typed. The check refuses a field the chosen
 * class cannot take, rather than clearing it while the annotator looks away.
 */
export function placeForPrecision(p: Place, precision: Place["precision"]): Place {
  return { ...p, precision }
}

/** The precision the fields already imply; the annotator still chooses. */
export function suggestPlacePrecision(p: Place): Place["precision"] {
  if (p.km !== null || (p.lon !== null && p.lat !== null)) return "exact_km"
  if (p.stretch_from.trim() !== "" && p.stretch_to.trim() !== "") return "stretch"
  if (p.municipalities !== null && p.municipalities.length > 0) return "municipality"
  return "unknown"
}

/**
 * A short label for a new site: the km when the video gives one, so frames at
 * different points within that km are one site, then the stretch, then the
 * municipality. The annotator may replace it before saving.
 */
export function suggestSiteLabel(p: Place, municipalities: Municipality[]): string {
  if (p.km !== null && Number.isFinite(p.km)) return `km ${Math.floor(p.km)}`
  if (p.stretch_from.trim() !== "" && p.stretch_to.trim() !== "")
    return `${p.stretch_from.trim()} \u2192 ${p.stretch_to.trim()}`
  if (municipalities.length > 0) return municipalities[0].name
  return ""
}

export interface SiteGroup {
  site: Site
  frames: Frame[]
}

/**
 * Frames grouped by site, in the order sites were made, each site's frames in
 * the order of their recording dates (unknown dates last), so the list reads
 * as the sequence the export writes.
 */
export function framesBySite(sites: Site[], frames: Frame[]): SiteGroup[] {
  // Unknown sorts after every date; compared by code unit, as Go does.
  const key = (d: string) => (d === UNKNOWN ? "~" : d)
  const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0)
  return sites
    .map((site) => ({
      site,
      frames: frames
        .filter((f) => f.site_id === site.id)
        .sort(
          (a, b) =>
            cmp(key(a.answer.recorded_date), key(b.answer.recorded_date)) ||
            cmp(key(a.answer.recorded_time), key(b.answer.recorded_time)) ||
            a.video_id - b.video_id ||
            a.offset_s - b.offset_s ||
            a.id - b.id
        ),
    }))
    .filter((g) => g.frames.length > 0)
}
