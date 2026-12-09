import { describe, expect, it } from "vitest"
import type { VideoState } from "./types"
import {
  restoreVideoProjectDefaults,
  videoProjectDefaultsKey,
} from "./videoProjectDefaults"

const root = "/data/TERRA-unicef"

function reference(path: string) {
  return {
    path,
    sha256: "hash",
    bytes: 1,
    status: "same" as const,
    current_sha256: "hash",
  }
}

function videoState(overrides: Partial<VideoState> = {}): VideoState {
  return {
    road: reference(`${root}/results/layers/br230_map/path_vertices.csv`),
    reserve: reference(`${root}/results/tables/data_use/reserve_2026.csv`),
    boundaries: reference(
      `${root}/data/raw/ibge/amazonia_legal_2024/Mun_Amazonia_Legal_2024_shp.zip`
    ),
    export_dir: `${root}/results/reading/video_frames`,
    km_zero: 2484.4,
    km_zero_default: 2484.4,
    ...overrides,
  }
}

describe("restoring video-project defaults", () => {
  it("keeps saved defaults separate for each account and guests", () => {
    expect(videoProjectDefaultsKey("account-a")).not.toBe(
      videoProjectDefaultsKey("account-b")
    )
    expect(videoProjectDefaultsKey(undefined)).toBe("video-project-defaults:guest")
  })

  it("uses the open project's references and matching TERRA-unicef folder", () => {
    const defaults = restoreVideoProjectDefaults(videoState(), {
      roadPath: "/old/road.csv",
      unicefDir: "/old",
    })

    expect(defaults).toEqual({
      unicefDir: root,
      roadPath: `${root}/results/layers/br230_map/path_vertices.csv`,
      reservePath: `${root}/results/tables/data_use/reserve_2026.csv`,
      boundariesPath: `${root}/data/raw/ibge/amazonia_legal_2024/Mun_Amazonia_Legal_2024_shp.zip`,
      exportDir: `${root}/results/reading/video_frames`,
    })
  })

  it("uses saved paths when no video project is open", () => {
    const saved = {
      unicefDir: root,
      roadPath: `${root}/road.csv`,
      reservePath: `${root}/reserve.csv`,
      boundariesPath: `${root}/boundaries.zip`,
      exportDir: `${root}/exports`,
    }

    expect(restoreVideoProjectDefaults(null, saved)).toEqual(saved)
  })

  it("does not claim a TERRA-unicef folder for relinked references", () => {
    const defaults = restoreVideoProjectDefaults(
      videoState({ road: reference("/other/road.csv") }),
      { unicefDir: root }
    )

    expect(defaults.unicefDir).toBe("")
    expect(defaults.roadPath).toBe("/other/road.csv")
  })

  it("ignores malformed saved values", () => {
    expect(restoreVideoProjectDefaults(null, { roadPath: 5 })).toEqual({
      unicefDir: "",
      roadPath: "",
      reservePath: "",
      boundariesPath: "",
      exportDir: "",
    })
  })
})
