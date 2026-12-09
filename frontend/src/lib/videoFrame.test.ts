import { describe, expect, it } from "vitest"
import type { Frame, FrameDraft, Site, VehicleCount } from "./types"
import {
  emptyAnswer,
  formatOffset,
  framesBySite,
  normalizeDate,
  normalizeTime,
  parseLocalKm,
  parseOffset,
  placeForPrecision,
  missingForSave,
  setGradeCount,
  setVehicleCount,
  suggestPlacePrecision,
  suggestSiteLabel,
  toggleGrade,
  toggleIntervention,
  toggleVehicle,
} from "./videoFrame"

describe("a road km typed in the calibration", () => {
  it("reads a point or a comma as the decimal mark and the other as thousands", () => {
    expect(parseLocalKm("2484.4")).toBe(2484.4)
    expect(parseLocalKm("2.484,4")).toBe(2484.4)
    expect(parseLocalKm("2,484.4")).toBe(2484.4)
    expect(parseLocalKm("2484,4")).toBe(2484.4)
    expect(parseLocalKm("2484")).toBe(2484)
    expect(parseLocalKm("")).toBeNull()
    expect(parseLocalKm("abc")).toBeNull()
  })
})

describe("the time in the video", () => {
  it("reads seconds, minutes and hours as the player writes them", () => {
    expect(parseOffset("83")).toBe(83)
    expect(parseOffset("1:23")).toBe(83)
    expect(parseOffset(" 1:02:03 ")).toBe(3723)
    expect(parseOffset("1:75")).toBeNull()
    expect(parseOffset("1m23")).toBeNull()
    expect(parseOffset("")).toBeNull()
  })
  it("writes it back the same way", () => {
    expect(formatOffset(83)).toBe("1:23")
    expect(formatOffset(3723)).toBe("1:02:03")
    expect(formatOffset(5)).toBe("0:05")
  })
})

describe("dates and times as videos give them", () => {
  it("reads ISO and day-first dates that exist", () => {
    expect(normalizeDate("2026-04-16")).toBe("2026-04-16")
    expect(normalizeDate("16/04/2026")).toBe("2026-04-16")
    expect(normalizeDate("15/04/26")).toBe("2026-04-15")
    expect(normalizeDate("Unknown")).toBe("unknown")
    expect(normalizeDate("31/02/2026")).toBeNull()
    expect(normalizeDate("04/2026")).toBeNull()
  })
  it("reads 24-hour, 12-hour and Brazilian times", () => {
    expect(normalizeTime("19:00")).toBe("19:00")
    expect(normalizeTime("07:43 PM")).toBe("19:43")
    expect(normalizeTime("12:05 am")).toBe("00:05")
    expect(normalizeTime("19h")).toBe("19:00")
    expect(normalizeTime("19h30")).toBe("19:30")
    expect(normalizeTime("unknown")).toBe("unknown")
    expect(normalizeTime("25:00")).toBeNull()
    expect(normalizeTime("19")).toBeNull()
  })
})

describe("the vehicle lists", () => {
  it("keeps cannot tell apart from the kinds of vehicle", () => {
    let list = toggleVehicle([], "car")
    list = toggleVehicle(list, "school_bus")
    expect(list.map((v) => v.kind)).toEqual(["car", "school_bus"])
    list = toggleVehicle(list, "cannot_tell")
    expect(list).toEqual([{ kind: "cannot_tell", count: null }])
    list = toggleVehicle(list, "tractor")
    expect(list.map((v) => v.kind)).toEqual(["tractor"])
    expect(toggleVehicle(list, "tractor")).toEqual([])
  })
  it("takes a count only as a whole number from 1", () => {
    const list = toggleVehicle([], "truck_loaded")
    expect(setVehicleCount(list, "truck_loaded", "3")[0].count).toBe(3)
    expect(setVehicleCount(list, "truck_loaded", "0")[0].count).toBeNull()
    expect(setVehicleCount(list, "truck_loaded", "2.5")[0].count).toBeNull()
    expect(setVehicleCount(list, "truck_loaded", "")[0].count).toBeNull()
  })
})

describe("the difficulty of vehicles passing", () => {
  it("counts each grade of a kind on its own", () => {
    let list = toggleVehicle([], "car")
    list = toggleGrade(list, "car", "normal")
    list = toggleGrade(list, "car", "with_help")
    list = setGradeCount(list, "car", "normal", "2")
    expect(list[0].difficulty).toEqual([
      { grade: "normal", count: 2 },
      { grade: "with_help", count: null },
    ])
    expect(toggleGrade(list, "car", "normal")[0].difficulty).toEqual([
      { grade: "with_help", count: null },
    ])
  })
})

describe("what a frame still needs", () => {
  it("requires blur confirmation when replacing a saved frame's image", () => {
    const frame: FrameDraft = {
      frame_id: 1,
      video_id: 1,
      video: null,
      offset_s: 90,
      image_path: "/corrected.png",
      blurred: false,
      site_id: 1,
      new_site_label: "",
      answer: emptyAnswer(),
      accept_test_period: false,
      opened_at: "",
    }
    const flags = { isNew: false, placeOK: true, needsAcceptance: false }
    expect(missingForSave(frame, flags)).toContain(
      "the mark that faces and plates are blurred"
    )
    expect(missingForSave({ ...frame, blurred: true }, flags)).not.toContain(
      "the mark that faces and plates are blurred"
    )
  })

  it("names every missing answer, and nothing once all are given", () => {
    const d = {
      frame_id: null,
      video_id: 1,
      video: null,
      offset_s: 90,
      image_path: "/frame.png",
      blurred: false,
      site_id: 1,
      new_site_label: "",
      answer: {
        ...emptyAnswer(),
        recorded_date: "2026-11-20",
        recorded_time: "unknown",
      },
      accept_test_period: false,
      opened_at: "",
    }
    const flags = { isNew: true, placeOK: true, needsAcceptance: true }
    expect(missingForSave(d, flags)).toEqual([
      "the mark that faces and plates are blurred",
      "how the date is known",
      "the mechanism",
      "the surface",
      "water standing in ruts",
      "the rut depth",
      "confirmation of the test-period frame (Recording & environment section)",
    ])
    const done = {
      ...d,
      blurred: true,
      accept_test_period: true,
      answer: {
        ...d.answer,
        date_source: "title",
        mechanism: "dust",
        surface: "dry",
        standing_water: "no",
        rut_depth: "up_to_quarter",
        vehicles_stuck: [] as VehicleCount[],
        vehicles_passing: [] as VehicleCount[],
      },
    }
    expect(missingForSave(done, flags)).toEqual([])
  })

  it("requires a status and vehicle-specific details for segmented vehicles", () => {
    const frame: FrameDraft = {
      frame_id: null,
      video_id: 1,
      video: null,
      offset_s: 90,
      image_path: "/frame.png",
      blurred: true,
      site_id: 1,
      new_site_label: "",
      answer: {
        ...emptyAnswer(),
        recorded_date: "2026-11-20",
        recorded_time: "unknown",
        date_source: "title",
        mechanism: "dust",
        surface: "dry",
        standing_water: "no",
        rut_depth: "up_to_quarter",
        annotations: {
          version: 2,
          instances: [
            {
              id: 1,
              classKey: "car",
              shape: { kind: "box" as const, x: 0, y: 0, width: 10, height: 10 },
            },
          ],
        },
      },
      accept_test_period: true,
      opened_at: "",
    }
    const flags = { isNew: true, placeOK: true, needsAcceptance: true }
    expect(missingForSave(frame, flags)).toContain(
      "the status of each segmented vehicle (right-click it)"
    )
    const annotations = frame.answer.annotations
    if (!annotations) throw new Error("test annotations are missing")
    annotations.instances[0] = {
      ...annotations.instances[0],
      vehicleStatus: "stuck",
      interventions: ["towed_by_vehicle"],
    }
    expect(missingForSave(frame, flags)).toEqual([])
  })

  it("accepts a linked rescuer without a generic tow answer and rejects an invalid link", () => {
    const frame: FrameDraft = {
      frame_id: null,
      video_id: 1,
      video: null,
      offset_s: 90,
      image_path: "/frame.png",
      blurred: true,
      site_id: 1,
      new_site_label: "",
      answer: {
        ...emptyAnswer(),
        recorded_date: "2026-11-20",
        recorded_time: "unknown",
        date_source: "title",
        mechanism: "dust",
        surface: "dry",
        standing_water: "no",
        rut_depth: "up_to_quarter",
        annotations: {
          version: 3,
          instances: [
            {
              id: 1,
              classKey: "loaded_truck",
              vehicleStatus: "stuck",
              recoveryVehicleId: 2,
              shape: { kind: "box", x: 0, y: 0, width: 10, height: 10 },
            },
            {
              id: 2,
              classKey: "car",
              vehicleStatus: "passing",
              difficulty: "normal",
              shape: { kind: "box", x: 20, y: 0, width: 10, height: 10 },
            },
          ],
        },
      },
      accept_test_period: true,
      opened_at: "",
    }
    const flags = { isNew: true, placeOK: true, needsAcceptance: true }
    expect(missingForSave(frame, flags)).toEqual([])

    const annotations = frame.answer.annotations
    if (!annotations) throw new Error("test annotations are missing")
    annotations.instances[1].classKey = "atv"
    expect(missingForSave(frame, flags)).toContain(
      "a vehicle that can pull the selected loaded truck"
    )
  })
})

describe("the interventions", () => {
  it("takes several, with none and cannot tell standing alone", () => {
    let list = toggleIntervention([], "towed_by_tractor")
    list = toggleIntervention(list, "people_pushing")
    expect(list).toEqual(["towed_by_tractor", "people_pushing"])
    expect(toggleIntervention(list, "none")).toEqual(["none"])
    expect(toggleIntervention(["cannot_tell"], "gravel_added")).toEqual([
      "gravel_added",
    ])
    expect(toggleIntervention(list, "people_pushing")).toEqual(["towed_by_tractor"])
  })
})

describe("the place", () => {
  it("keeps every field when the precision class changes", () => {
    const exact = {
      ...emptyAnswer().place,
      precision: "exact_km" as const,
      km: 147,
      km_reference: "from_altamira",
      lon: -53.2,
      lat: -3.6,
      municipalities: ["1508159"],
    }
    const m = placeForPrecision(exact, "municipality")
    expect(m.precision).toBe("municipality")
    expect(m.km).toBe(147)
    expect(m.lon).toBe(-53.2)
    expect(m.municipalities).toEqual(["1508159"])
    expect(placeForPrecision(exact, "exact_km").lon).toBe(-53.2)
  })

  it("suggests the precision the filled fields imply", () => {
    const p = emptyAnswer().place
    expect(suggestPlacePrecision({ ...p, km: 124 })).toBe("exact_km")
    expect(suggestPlacePrecision({ ...p, lon: -53.1, lat: -3.5 })).toBe("exact_km")
    expect(
      suggestPlacePrecision({
        ...p,
        stretch_from: "Medicilândia",
        stretch_to: "Uruará",
      })
    ).toBe("stretch")
    expect(suggestPlacePrecision({ ...p, municipalities: ["1508159"] })).toBe(
      "municipality"
    )
    expect(suggestPlacePrecision(p)).toBe("unknown")
  })

  it("suggests a short site label from the km, then the stretch, then the municipality", () => {
    const p = emptyAnswer().place
    const uruara = { code: "1508159", name: "Uruará", state: "PA" }
    expect(suggestSiteLabel({ ...p, km: 124.7 }, [uruara])).toBe("km 124")
    expect(
      suggestSiteLabel({ ...p, stretch_from: "Medicilândia", stretch_to: "Uruará" }, [
        uruara,
      ])
    ).toBe("Medicilândia → Uruará")
    expect(suggestSiteLabel(p, [uruara])).toBe("Uruará")
    expect(suggestSiteLabel(p, [])).toBe("")
  })
})

describe("frames by site", () => {
  it("lists each site's frames in the order of their recording dates", () => {
    const frame = (id: number, site: number, date: string): Frame =>
      ({
        id,
        site_id: site,
        video_id: 1,
        offset_s: 0,
        answer: { ...emptyAnswer(), recorded_date: date, recorded_time: "unknown" },
      }) as Frame
    const sites = [
      { id: 1, label: "stream", created_at: "", frames: 3 },
      { id: 2, label: "empty", created_at: "", frames: 0 },
    ] as Site[]
    const groups = framesBySite(sites, [
      frame(1, 1, "2026-04-16"),
      frame(2, 1, "unknown"),
      frame(3, 1, "2026-04-15"),
    ])
    expect(groups).toHaveLength(1)
    expect(groups[0].frames.map((f) => f.id)).toEqual([3, 1, 2])
  })
})
