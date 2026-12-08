import { useCallback, useEffect, useState } from "react"
import { api, errorText } from "@/lib/api"
import { formatNumber, formatTime } from "@/lib/format"
import { frameClimateInputsMatch } from "@/lib/frameClimate"
import type { Frame, FrameClimateObservation } from "@/lib/types"
import { Button, cn } from "@/components/ui"

export function FrameClimatePanel({
  frame,
  kmZero,
}: {
  frame: Frame | null
  kmZero: number | null
}) {
  const [observation, setObservation] = useState<FrameClimateObservation | null>(null)
  const [loading, setLoading] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState("")

  useEffect(() => {
    if (!frame) {
      setObservation(null)
      setLoading(false)
      setError("")
      return
    }
    let alive = true
    setLoading(true)
    setError("")
    api
      .frameClimate(frame.id)
      .then((saved) => {
        if (alive) setObservation(saved)
      })
      .catch((e: unknown) => {
        if (alive) setError(errorText(e))
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [frame?.id, frame?.revision])

  const refresh = useCallback(async () => {
    if (!frame) return
    setBusy(true)
    setError("")
    try {
      setObservation(await api.enrichFrameClimate(frame.id))
    } catch (e) {
      setError(errorText(e))
    } finally {
      setBusy(false)
    }
  }, [frame])
  const inputsMatch =
    !!frame &&
    !!observation &&
    frameClimateInputsMatch(
      {
        frameID: frame.id,
        recordedDate: frame.answer.recorded_date,
        recordedTime: frame.answer.recorded_time,
        dateSource: frame.answer.date_source,
        place: frame.answer.place,
        kmZero,
      },
      observation
    )

  return (
    <div className="space-y-3 text-label">
      {frame ? (
        <>
          <p className="text-muted-foreground">
            Open-Meteo estimates; NASA precipitation requires the Earthdata token.
          </p>
          <Button
            size="dense"
            disabled={busy || loading}
            onClick={() => void refresh()}
          >
            {busy
              ? "Retrieving…"
              : observation && inputsMatch
                ? "Refresh climate data"
                : "Fetch climate data"}
          </Button>
          {loading ? (
            <p className="text-muted-foreground">Loading saved result…</p>
          ) : observation ? (
            inputsMatch ? (
              <ClimateReadout
                observation={observation}
                reused={observation.revision !== frame.revision}
              />
            ) : (
              <div className="space-y-2">
                <p className="text-warning">
                  Climate inputs changed since revision {observation.revision}. Fetch
                  data for this frame.
                </p>
                <details className="text-meta text-muted-foreground">
                  <summary className="cursor-pointer">
                    Previous result · revision {observation.revision}
                  </summary>
                  <div className="mt-2">
                    <ClimateReadout observation={observation} />
                  </div>
                </details>
              </div>
            )
          ) : (
            <p className="text-muted-foreground">No climate data yet.</p>
          )}
          {error && (
            <p role="alert" className="text-destructive-quiet">
              {error}
            </p>
          )}
        </>
      ) : (
        <p className="text-muted-foreground">Save frame to enable climate retrieval.</p>
      )}
    </div>
  )
}

function ClimateReadout({
  observation,
  reused = false,
}: {
  observation: FrameClimateObservation
  reused?: boolean
}) {
  const { snapshot } = observation
  const hasSourceReason = snapshot.sources.some((source) => source.reason !== "")
  const date =
    snapshot.recorded_date && snapshot.recorded_date !== "unknown"
      ? snapshot.recorded_date
      : "Unknown"
  const time =
    snapshot.recorded_time && snapshot.recorded_time !== "unknown"
      ? snapshot.recorded_time
      : "Unknown"
  const pointSource =
    snapshot.point_source === "km_from_altamira" && snapshot.km_stated !== null
      ? `KM ${formatNumber(snapshot.km_stated, 1)} from Altamira`
      : snapshot.point_source || "Not resolved"
  const coordinates =
    snapshot.latitude !== null && snapshot.longitude !== null
      ? `lat ${formatNumber(snapshot.latitude, 6)}, lon ${formatNumber(snapshot.longitude, 6)}`
      : ""

  return (
    <div className="space-y-3">
      <div className="space-y-1 rounded-sm border border-border bg-sunk p-2.5">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
          <span
            className={cn(
              "rounded-sm border px-2 py-0.5 text-meta font-medium",
              statusClass(snapshot.status)
            )}
          >
            {statusLabel(snapshot.status)}
          </span>
          <span className="text-meta text-muted-foreground">
            Obs. {observation.id} · rev. {observation.revision}
            {reused ? " · inputs unchanged" : ""}
          </span>
        </div>
        <p className="text-meta text-foreground">
          Retrieved {formatTime(snapshot.retrieved_at)}
          {snapshot.timezone ? ` · ${snapshot.timezone}` : ""}
        </p>
        {coordinates && (
          <p className="text-meta text-muted-foreground">
            {pointSource} · {coordinates}
          </p>
        )}
        {time === "Unknown" && (
          <p className="text-meta text-muted-foreground">Recording time unknown</p>
        )}
        <details className="pt-1 text-meta">
          <summary className="cursor-pointer text-muted-foreground">
            Observation details
          </summary>
          <div className="mt-1 space-y-0.5 text-muted-foreground">
            <p>
              Recorded {date} at {time}
            </p>
            <p>Point source: {pointSource}</p>
            {snapshot.km_zero !== null && (
              <p>Local KM 0: road km {formatNumber(snapshot.km_zero, 1)}</p>
            )}
            {snapshot.point_uncertainty_km !== null && (
              <p>
                Recorded point uncertainty:{" "}
                {formatNumber(snapshot.point_uncertainty_km, 1)} km
              </p>
            )}
          </div>
        </details>
      </div>
      {snapshot.reason && !hasSourceReason && (
        <p
          role="alert"
          className="rounded-sm border border-warning/40 bg-warning/10 px-2.5 py-2 text-label text-warning"
        >
          Climate data could not be retrieved: {snapshot.reason}
        </p>
      )}
      <div className="space-y-2">
        {snapshot.sources.map((source) => {
          const measurements = snapshot.measurements.filter(
            (measurement) => measurement.source === source.dataset
          )
          return (
            <section
              key={`${source.provider}:${source.dataset}`}
              className="space-y-2 rounded-sm border border-border p-2.5"
            >
              <header className="flex flex-wrap items-center justify-between gap-1">
                <h3 className="text-label font-medium text-foreground">
                  {source.dataset}
                </h3>
                <span
                  className={cn(
                    "rounded-sm border px-2 py-0.5 text-meta font-medium",
                    statusClass(source.status)
                  )}
                >
                  {statusLabel(source.status)}
                </span>
              </header>
              {source.reason && (
                <details className="rounded-sm border border-destructive-quiet/35 bg-destructive/10 px-2.5 py-2">
                  <summary className="cursor-pointer text-meta text-destructive-quiet">
                    {sourceReasonSummary(source.reason)}
                  </summary>
                  <p className="mt-1 text-meta break-words text-muted-foreground">
                    {source.reason}
                  </p>
                </details>
              )}
              {measurements.length > 0 && (
                <>
                  {source.dataset === "ERA5-Land" && (
                    <p className="text-meta text-muted-foreground">
                      {time === "Unknown" ? "Daily summary" : "Hourly estimate"}
                    </p>
                  )}
                  {source.status === "available" &&
                    measurements.some((measurement) => measurement.value === null) && (
                      <p className="text-meta text-muted-foreground">
                        {measurements.every((measurement) => measurement.value === null)
                          ? "No values returned for this period."
                          : "Some variables have no value for this period."}
                      </p>
                    )}
                  {source.status === "available" ||
                  measurements.some((measurement) => measurement.value !== null) ? (
                    <dl className="grid grid-cols-2 gap-2">
                      {measurements.map((measurement) => (
                        <div
                          key={measurement.key}
                          className="min-w-0 rounded-sm bg-sunk px-2 py-1.5"
                        >
                          <dt className="text-meta text-muted-foreground">
                            {measurementLabel(measurement.key, measurement.label)}
                          </dt>
                          <dd
                            className={cn(
                              "mt-0.5 text-label font-medium",
                              measurement.value === null
                                ? "text-warning"
                                : "text-foreground"
                            )}
                          >
                            {measurement.value === null
                              ? "No data"
                              : `${formatNumber(measurement.value, 2)} ${measurement.unit}`}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  ) : (
                    <details className="text-meta text-muted-foreground">
                      <summary className="cursor-pointer">
                        {measurements.length} measurements unavailable
                      </summary>
                      <ul className="mt-1 list-inside list-disc">
                        {measurements.map((measurement) => (
                          <li key={measurement.key}>{measurement.label}</li>
                        ))}
                      </ul>
                    </details>
                  )}
                </>
              )}
              <details className="border-t border-border pt-1.5 text-meta">
                <summary className="cursor-pointer text-muted-foreground">
                  Source details
                </summary>
                <div className="mt-1 space-y-1 text-muted-foreground">
                  <p>
                    {source.provider} · {source.version} · {source.resolution}
                  </p>
                  <p>{source.license}</p>
                  <p>{source.attribution}</p>
                </div>
              </details>
            </section>
          )
        })}
      </div>
    </div>
  )
}

function statusLabel(status: string): string {
  switch (status) {
    case "available":
      return "Available"
    case "partial":
      return "Partial results"
    case "unavailable":
      return "Unavailable"
    case "not queried":
      return "Not queried"
    default:
      return status
  }
}

function statusClass(status: string): string {
  switch (status) {
    case "available":
      return "border-success/35 text-success"
    case "partial":
      return "border-warning/40 bg-warning/10 text-warning"
    case "unavailable":
      return "border-destructive-quiet/35 bg-destructive/10 text-destructive-quiet"
    default:
      return "border-border text-muted-foreground"
  }
}

function sourceReasonSummary(reason: string): string {
  if (reason.includes("no Earthdata token is saved")) {
    return "No Earthdata token · add in Settings"
  }
  if (reason.includes("Earthdata rejected the token")) {
    return "Token rejected · replace it in Settings"
  }
  if (reason.includes("redirected the request to Earthdata Login")) {
    return "Earthdata login redirect · check token in Settings"
  }
  if (reason.includes("read NASA IMERG CSV")) {
    return "Unexpected NASA response format"
  }
  return "Source data unavailable"
}

function measurementLabel(key: string, fallback: string): string {
  const labels: Record<string, string> = {
    air_temperature: "Air temperature",
    relative_humidity: "Humidity",
    recorded_day_precipitation: "Precipitation · recording day",
    rainfall_intensity: "Max hourly rain",
    wind_speed: "Wind speed",
    soil_moisture_0_7cm: "Soil moisture · 0–7 cm",
    precip_24h: "Rain · prior day",
    precip_48h: "Rain · prior 2 days",
    precip_72h: "Rain · prior 3 days",
    precip_5d: "Rain · prior 5 days",
    precip_7d: "Rain · prior 7 days",
    days_since_rain: "Days since significant rain",
  }
  return labels[key] ?? fallback
}
