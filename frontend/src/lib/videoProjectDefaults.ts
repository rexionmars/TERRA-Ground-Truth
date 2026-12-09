import type { VideoState } from "./types"

export interface VideoProjectDefaults {
  unicefDir: string
  roadPath: string
  reservePath: string
  boundariesPath: string
  exportDir: string
}

const EMPTY_DEFAULTS: VideoProjectDefaults = {
  unicefDir: "",
  roadPath: "",
  reservePath: "",
  boundariesPath: "",
  exportDir: "",
}

const UNICEF_ROAD = "results/layers/br230_map/path_vertices.csv"
const UNICEF_RESERVE_DIR = "results/tables/data_use"
const UNICEF_BOUNDARIES =
  "data/raw/ibge/amazonia_legal_2024/Mun_Amazonia_Legal_2024_shp.zip"
const UNICEF_EXPORTS = "results/reading/video_frames"

export function videoProjectDefaultsKey(accountID: string | undefined): string {
  return `video-project-defaults:${accountID || "guest"}`
}

function storedDefaults(value: unknown): VideoProjectDefaults {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    return { ...EMPTY_DEFAULTS }
  const saved = value as Record<string, unknown>
  const read = (key: keyof VideoProjectDefaults) =>
    typeof saved[key] === "string" ? saved[key] : ""
  return {
    unicefDir: read("unicefDir"),
    roadPath: read("roadPath"),
    reservePath: read("reservePath"),
    boundariesPath: read("boundariesPath"),
    exportDir: read("exportDir"),
  }
}

function normalized(path: string): string {
  return path.replaceAll("\\", "/")
}

function folderForUnicefFiles(video: VideoState): string {
  const road = normalized(video.road.path)
  if (!road.endsWith(UNICEF_ROAD)) return ""

  const root = road.slice(0, -UNICEF_ROAD.length).replace(/\/$/, "") || "/"
  const underRoot = (relative: string) => `${root === "/" ? "" : root}/${relative}`

  if (
    normalized(video.boundaries.path) !== underRoot(UNICEF_BOUNDARIES) ||
    normalized(video.export_dir) !== underRoot(UNICEF_EXPORTS)
  )
    return ""

  const reservePrefix = `${underRoot(UNICEF_RESERVE_DIR)}/`
  const reserve = normalized(video.reserve.path)
  if (!reserve.startsWith(reservePrefix)) return ""
  const reserveName = reserve.slice(reservePrefix.length)
  if (!reserveName.startsWith("reserve_") || !reserveName.endsWith(".csv")) return ""

  return root
}

/** Reuse source paths without carrying a previous project's output folder or name. */
export function restoreVideoProjectDefaults(
  video: VideoState | null,
  stored: unknown
): VideoProjectDefaults {
  const saved = storedDefaults(stored)
  if (!video) return saved

  const sameReferences =
    saved.roadPath === video.road.path &&
    saved.reservePath === video.reserve.path &&
    saved.boundariesPath === video.boundaries.path &&
    saved.exportDir === video.export_dir

  return {
    unicefDir: folderForUnicefFiles(video) || (sameReferences ? saved.unicefDir : ""),
    roadPath: video.road.path,
    reservePath: video.reserve.path,
    boundariesPath: video.boundaries.path,
    exportDir: video.export_dir,
  }
}
