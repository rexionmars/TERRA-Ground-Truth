import type { FrameClimateObservation, Place } from "./types"

export interface ClimateInputs {
  frameID: number
  recordedDate: string
  recordedTime: string
  dateSource: string
  place: Place
  kmZero: number | null
}

export function frameClimateInputsMatch(
  inputs: ClimateInputs,
  observation: FrameClimateObservation
): boolean {
  const { snapshot } = observation
  if (
    snapshot.frame_id !== inputs.frameID ||
    snapshot.recorded_date !== inputs.recordedDate ||
    normalizeTime(snapshot.recorded_time) !== normalizeTime(inputs.recordedTime) ||
    snapshot.date_source !== inputs.dateSource ||
    inputs.place.precision !== "exact_km"
  ) {
    return false
  }

  if (inputs.place.lat !== null && inputs.place.lon !== null) {
    return (
      snapshot.point_source === "coordinates" &&
      snapshot.latitude !== null &&
      snapshot.longitude !== null &&
      sameNumber(snapshot.latitude, inputs.place.lat) &&
      sameNumber(snapshot.longitude, inputs.place.lon)
    )
  }

  return (
    inputs.place.km !== null &&
    inputs.place.km_reference === "from_altamira" &&
    inputs.kmZero !== null &&
    snapshot.point_source === "km_from_altamira" &&
    snapshot.km_stated !== null &&
    snapshot.km_reference === inputs.place.km_reference &&
    snapshot.km_zero !== null &&
    sameNumber(snapshot.km_stated, inputs.place.km) &&
    sameNumber(snapshot.km_zero, inputs.kmZero)
  )
}

function normalizeTime(value: string): string {
  const time = value.trim()
  return time === "" || time === "unknown" ? "unknown" : time
}

function sameNumber(left: number, right: number): boolean {
  return (
    Number.isFinite(left) && Number.isFinite(right) && Math.abs(left - right) < 1e-9
  )
}
