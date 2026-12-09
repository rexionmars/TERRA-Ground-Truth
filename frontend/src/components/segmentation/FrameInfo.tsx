import type { ReactNode } from "react"
import type { FrameFormState } from "@/components/FrameForm"
import { CaretDown } from "@/components/icons"
import { formatCount, formatNumber, formatTime } from "@/lib/format"
import { parseLocalKm, suggestSiteLabel } from "@/lib/videoFrame"
import { FrameClimatePanel } from "@/components/FrameClimatePanel"
import type {
  AccountUser,
  Frame,
  Option,
  Site,
  VideoLists,
  VideoRow,
} from "@/lib/types"
import type { Size } from "@/lib/viewport"

/**
 * What the workspace knows about the frame without being told again: the
 * video, the place, the image, the road check and the answers already given,
 * read-only. The form is the one place they are edited, and it is the state
 * this reads.
 */
export function FrameInfo({
  frame,
  accountUser,
  form,
  lists,
  videos,
  sites,
  imageSize,
  kmZero,
}: {
  frame: Frame | null
  accountUser: AccountUser | null
  form: FrameFormState
  lists: VideoLists
  videos: VideoRow[]
  sites: Site[]
  imageSize: Size | null
  kmZero: number | null
}) {
  const video = form.videoId !== null ? videos.find((v) => v.id === form.videoId) : null
  const url = video?.url ?? form.newVideo.url
  const place = form.answer.place
  const frameSize =
    frame && frame.image.width !== null && frame.image.height !== null
      ? { width: frame.image.width, height: frame.image.height }
      : null
  const size = imageSize ?? frameSize

  const precision = optionLabel(lists.precisions, place.precision)
  const kmTyped = parseLocalKm(form.kmText)
  const kmValue = place.km ?? kmTyped
  const km = kmValue !== null ? `km ${formatNumber(kmValue, 1)}` : ""
  const kmReference =
    kmValue !== null && place.km_reference !== ""
      ? optionLabel(lists.km_references, place.km_reference)
      : ""
  const direction =
    place.stretch_from !== "" || place.stretch_to !== ""
      ? `${place.stretch_from || "?"} to ${place.stretch_to || "?"}`
      : ""
  const municipalities =
    form.municipalities.map((m) => `${m.name} (${m.state})`).join(", ") || "None chosen"
  const site =
    frame?.site_label ||
    (form.siteId !== null
      ? (sites.find((s) => s.id === form.siteId)?.label ?? `site ${form.siteId}`)
      : form.newSiteLabel.trim() ||
        suggestSiteLabel(
          {
            ...place,
            km: kmTyped,
          },
          form.municipalities
        ))
  const published = video
    ? [video.platform, video.published_as_shown || video.published_date]
        .filter(Boolean)
        .join(", ")
    : ""
  const dateSource = form.answer.date_source
    ? optionLabel(lists.date_sources, form.answer.date_source)
    : ""
  const annotator = frame?.annotator_account
    ? accountUser && accountUser.id === frame.annotator_account
      ? accountUser.display_name
      : "TERRA account profile unavailable"
    : "No TERRA account recorded"
  const imagePath = frame?.image.path ?? (form.imagePath || "No image chosen")
  const hasImage = !!(frame?.image.path || form.imagePath)
  const blurred = frame ? frame.blurred : form.blurred
  const sha = frame?.image.sha256 ? `${frame.image.sha256.slice(0, 16)}…` : ""
  const recorded = [form.dateText || "date not set", form.timeText || "time not set"]
  const found = frame?.found ?? []

  return (
    <>
      <Fold title="Frame details" open>
        <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2 gap-y-1 text-label">
          <Row label="Video" value={url || "Not chosen"} mono={!!url} />
          {published && <Row label="Published" value={published} />}
          <Row label="Time" value={form.offsetText || "Not set"} mono />
          <Row label="Precision" value={precision} />
          {km && <Row label="Km" value={km} mono />}
          {kmReference && <Row label="Km counted" value={kmReference} />}
          {direction && (
            <Row
              label={place.precision === "stretch" ? "Stretch" : "Direction"}
              value={direction}
            />
          )}
          {place.lon !== null && place.lat !== null && (
            <Row
              label="Coordinates"
              value={`${formatNumber(place.lat, 6)}, ${formatNumber(place.lon, 6)}`}
              mono
            />
          )}
          <Row label="Municipalities" value={municipalities} />
          <Row label="Recorded" value={recorded.join(", ")} />
          {dateSource && <Row label="Date known" value={dateSource} />}
          <Row label="Site" value={site || "Not chosen"} />
          <Row label="Image" value={imagePath} mono />
          <Row
            label="Size"
            value={size ? `${size.width}×${size.height}` : "Not known"}
            mono
          />
          {sha && <Row label="SHA-256" value={sha} mono />}
          {frame && (
            <Row
              label="Image bytes"
              value={`${formatCount(frame.image.bytes)} bytes`}
              mono
            />
          )}
          {hasImage && (
            <Row label="Faces" value={blurred ? "Blurred" : "Not marked blurred"} />
          )}
          {frame && (
            <>
              <Row label="Revision" value={String(frame.revision)} mono />
              <Row label="Annotator" value={annotator} />
              {frame.annotator_account && (
                <Row label="Account" value={frame.annotator_account} mono />
              )}
              <Row label="Saved" value={formatTime(frame.updated_at)} mono />
            </>
          )}
          {frame?.test_period.in_test && (
            <>
              <Row label="Test years" value={frame.test_period.reason} />
              {frame.test_period_accepted_at && (
                <Row
                  label="Test kept"
                  value={formatTime(frame.test_period_accepted_at)}
                  mono
                />
              )}
            </>
          )}
        </dl>
      </Fold>
      {frame && (
        <Fold title="Road check">
          <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2 gap-y-1 text-label">
            <Row
              label="Boundaries"
              value={
                frame.outside_boundaries
                  ? "Outside every municipality in the boundary file"
                  : "Inside the boundary file"
              }
            />
            {found.length > 0 && (
              <Row
                label="Found"
                value={found.map((m) => `${m.name} (${m.state})`).join(", ")}
              />
            )}
            {frame.road_km !== null && (
              <Row label="Road km" value={formatNumber(frame.road_km, 1)} mono />
            )}
            {frame.road_distance_km !== null && (
              <Row
                label="From road"
                value={`${formatNumber(frame.road_distance_km, 1)} km`}
                mono
              />
            )}
          </dl>
        </Fold>
      )}
      {frame && (
        <Fold title="Climate and environment">
          <FrameClimatePanel frame={frame} kmZero={kmZero} />
        </Fold>
      )}
      <Fold title="Screen answers">
        <Answers form={form} lists={lists} />
      </Fold>
    </>
  )
}

function Fold({
  title,
  open,
  children,
}: {
  title: string
  open?: boolean
  children: ReactNode
}) {
  return (
    <details open={open} className="group border-b border-border">
      <summary className="flex h-8 cursor-pointer list-none items-center gap-1.5 px-3 [&::-webkit-details-marker]:hidden">
        <CaretDown className="size-3 shrink-0 -rotate-90 text-muted-foreground transition-transform group-open:rotate-0" />
        <span className="eyebrow">{title}</span>
      </summary>
      <div className="px-3 pb-3">{children}</div>
    </details>
  )
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <>
      <dt className="text-muted-foreground">{label}</dt>
      <dd
        className={`min-w-0 break-words text-foreground select-text ${mono ? "telemetry text-meta" : ""}`}
      >
        {value}
      </dd>
    </>
  )
}

function Answers({ form, lists }: { form: FrameFormState; lists: VideoLists }) {
  const answer = form.answer
  const rows: { label: string; value: string }[] = []
  const add = (label: string, value: string) => {
    if (value.trim() !== "") rows.push({ label, value })
  }

  const vehicle = (id: string) => optionLabel(lists.vehicles, id)
  const grade = (id: string) => optionLabel(lists.difficulty, id)

  add(
    "Mechanism",
    answer.mechanism ? optionLabel(lists.mechanisms, answer.mechanism) : ""
  )
  add("Surface", answer.surface ? optionLabel(lists.surfaces, answer.surface) : "")
  add(
    "Standing water",
    answer.standing_water
      ? optionLabel(lists.standing_water, answer.standing_water)
      : ""
  )
  add(
    "Rut depth",
    answer.rut_depth ? optionLabel(lists.rut_depths, answer.rut_depth) : ""
  )

  const stuck = (answer.vehicles_stuck ?? []).map(
    (v) => `${vehicle(v.kind)}${v.count !== null ? ` (${v.count})` : ""}`
  )
  add("Stuck", stuck.join(", "))

  const passing = (answer.vehicles_passing ?? []).map((v) => {
    const grades = (v.difficulty ?? [])
      .filter((g) => g.count !== null)
      .map((g) => `${grade(g.grade)} ${g.count}`)
    return grades.length > 0
      ? `${vehicle(v.kind)}: ${grades.join(", ")}`
      : vehicle(v.kind)
  })
  add("Passing", passing.join("; "))

  const interventions = (answer.interventions ?? []).map((id) =>
    optionLabel(lists.interventions, id)
  )
  add("Intervention", interventions.join(", "))

  add("Not visible", answer.not_visible)
  add("Observations", answer.observations ?? "")

  if (rows.length === 0) {
    return (
      <p className="text-label text-muted-foreground">
        No answer recorded for this frame yet.
      </p>
    )
  }
  return (
    <dl className="grid grid-cols-[6.5rem_minmax(0,1fr)] gap-x-2 gap-y-1 text-label">
      {rows.map((r) => (
        <Row key={r.label} label={r.label} value={r.value} />
      ))}
    </dl>
  )
}

function optionLabel(options: Option[], id: string): string {
  if (!id) return "Not answered"
  return options.find((o) => o.id === id)?.label ?? id
}
