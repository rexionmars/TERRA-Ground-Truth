import { describe, expect, it } from "vitest"
import type { ClimateSnapshot, FrameClimateObservation, Place } from "./types"
import { frameClimateInputsMatch, type ClimateInputs } from "./frameClimate"

function climatePlace(overrides: Partial<Place> = {}): Place {
  return {
    precision: "exact_km",
    km: 170,
    km_reference: "from_altamira",
    stretch_from: "",
    stretch_to: "",
    lon: null,
    lat: null,
    municipalities: [],
    ...overrides,
  }
}

function climateInputs(overrides: Partial<ClimateInputs> = {}): ClimateInputs {
  return {
    frameID: 17,
    recordedDate: "2026-04-04",
    recordedTime: "unknown",
    dateSource: "video",
    place: climatePlace(),
    kmZero: 2484.4,
    ...overrides,
  }
}

function climateObservation(
  overrides: Partial<ClimateSnapshot> = {}
): FrameClimateObservation {
  return {
    id: 8,
    frame_id: 17,
    revision: 2,
    snapshot: {
      frame_id: 17,
      revision: 2,
      recorded_date: "2026-04-04",
      recorded_time: "unknown",
      date_source: "video",
      latitude: -3.672517,
      longitude: -53.533881,
      point_source: "km_from_altamira",
      km_stated: 170,
      km_reference: "from_altamira",
      km_zero: 2484.4,
      point_uncertainty_km: 1,
      retrieved_at: "2026-12-08T16:52:00Z",
      timezone: "America/Santarem",
      status: "available",
      reason: "",
      sources: [],
      measurements: [],
      ...overrides,
    },
  }
}

describe("reusing climate data after a frame revision", () => {
  it("reuses an observation from an earlier revision when its climate inputs match", () => {
    expect(frameClimateInputsMatch(climateInputs(), climateObservation())).toBe(true)
  })

  it("does not reuse data when the recording date, time, or date source changes", () => {
    const observation = climateObservation()
    expect(
      frameClimateInputsMatch(
        climateInputs({ recordedDate: "2026-04-05" }),
        observation
      )
    ).toBe(false)
    expect(
      frameClimateInputsMatch(climateInputs({ recordedTime: "12:00" }), observation)
    ).toBe(false)
    expect(
      frameClimateInputsMatch(
        climateInputs({ dateSource: "publication_date" }),
        observation
      )
    ).toBe(false)
  })

  it("does not reuse data when the Altamira km or calibration changes", () => {
    const observation = climateObservation()
    expect(
      frameClimateInputsMatch(
        climateInputs({ place: climatePlace({ km: 171 }) }),
        observation
      )
    ).toBe(false)
    expect(frameClimateInputsMatch(climateInputs({ kmZero: 2485 }), observation)).toBe(
      false
    )
  })

  it("compares saved coordinates directly without depending on the km calibration", () => {
    const place = climatePlace({ km: null, lon: -53.533881, lat: -3.672517 })
    const observation = climateObservation({
      point_source: "coordinates",
      km_stated: null,
      km_reference: "",
      km_zero: null,
      point_uncertainty_km: 0,
    })
    expect(
      frameClimateInputsMatch(climateInputs({ place, kmZero: 9000 }), observation)
    ).toBe(true)
    expect(
      frameClimateInputsMatch(
        climateInputs({
          place: climatePlace({ km: null, lon: -53.533, lat: -3.672517 }),
          kmZero: 9000,
        }),
        observation
      )
    ).toBe(false)
  })
})
