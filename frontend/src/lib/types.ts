/*
  The JSON shapes the Go side returns, written by hand from the json tags in
  internal/gpkg, internal/annotation, internal/exports and the root package.
  The generated classes in wailsjs/go/models.ts carry the same fields, but type
  attribute values as `any`; these say what they are.
*/
import type { FeatureCollection } from "geojson"
import type { AnnotationSet } from "@/lib/annotations"

export type ColumnValue = string | number | boolean | null

export interface Column {
  name: string
  type: string
}

export interface Layer {
  name: string
  title: string
  description: string
  geometry_column: string
  geometry_type: string
  srs: string
  primary_key: string
  columns: Column[]
  feature_count: number
  spatial_index: boolean
  problem: string
}

export interface LayerSummary extends Layer {
  points: boolean
}

export interface Row {
  fid: number
  /** [longitude, latitude]; null when the geometry is empty */
  position: [number, number] | null
  values: ColumnValue[]
}

export interface Table {
  layer: string
  columns: Column[]
  rows: Row[]
}

export interface BBox {
  min_x: number
  min_y: number
  max_x: number
  max_y: number
}

export interface ContextFeatures extends FeatureCollection {
  truncated: boolean
}

export interface Category {
  id: string
  label: string
  description: string
}

export interface LayerSettings {
  name_column: string
  id_column: string
  info_columns: string[] | null
  hidden_columns: string[] | null
}

export interface Settings {
  annotator: string
  categories: Category[]
  layers: Record<string, LayerSettings>
  seed: number
}

export interface Source {
  path: string
  sha256: string
  bytes: number
}

/** "none": a project of video frames, which annotates no GeoPackage */
export type SourceStatus = "same" | "changed" | "missing" | "none"

export type ProjectKind = "points" | "video_frames"

export interface ProjectInfo {
  dir: string
  kind: ProjectKind
  name: string
  created_at: string
  source: Source
  source_status: SourceStatus
  current_sha256: string
  settings: Settings
  /** layers with a current sample */
  sampled_layers: string[] | null
  /** the project this one reads again; null when it is not a second reading */
  second_reading_of: Origin | null
  /** the reference files of a video-frame project; null for a project of points */
  video: VideoState | null
}

export interface ProjectState {
  info: ProjectInfo
  layers: Layer[]
  source_error: string
}

export type Side = "source" | "reference"

export interface Image {
  id: number
  layer: string
  fid: number
  side: Side
  /** relative to the project folder, with forward slashes */
  path: string
  sha256: string
  bytes: number
  width: number | null
  height: number | null
  origin: string
  detail: string
  captured_at: string
  /** YYYY-MM-DD of the basemap imagery in a map capture; "" otherwise */
  imagery_date: string
  imagery_source: string
}

/** What a map capture records of the imagery at the record. */
export interface Imagery {
  date: string
  source: string
}

/** One source of Esri's World Imagery at a point (internal/imagery). */
export interface ImagerySource {
  /** YYYY-MM-DD; "" when Esri gives none */
  date: string
  sensor: string
  product: string
  provider: string
  resolution_m: number
  accuracy_m: number
  min_level: number
  max_level: number
}

export interface Annotation {
  layer: string
  fid: number
  record_id: string
  record_name: string
  lon: number | null
  lat: number | null
  category: string
  first_category: string
  reference_label: string
  /** YYYY, YYYY-MM or YYYY-MM-DD; "not shown"; "" when not recorded */
  reference_date: string
  notes: string
  annotator: string
  /** The TERRA account signed in at the save, or "" when nobody was. */
  annotator_account: string
  created_at: string
  updated_at: string
  revision: number
}

export interface Entry {
  annotation: Annotation | null
  source_image: Image | null
  reference_image: Image | null
  revisions: number
}

export interface Summary {
  fid: number
  category: string
  saved: boolean
  has_source_image: boolean
  has_reference_image: boolean
}

export interface HistoryEntry {
  revision: number
  category: string
  reference_label: string
  reference_date: string
  notes: string
  annotator: string
  /** The TERRA account signed in at the save, or "" when nobody was. */
  annotator_account: string
  source_image_id: number | null
  reference_image_id: number | null
  /** when the record was opened before this save; null before it was kept */
  opened_at: string | null
  saved_at: string
}

export interface Draft {
  layer: string
  fid: number
  category: string
  reference_label: string
  reference_date: string
  notes: string
  /** RFC 3339 */
  opened_at: string
}

export interface NearRecord {
  layer: string
  fid: number
  title: string
  meters: number
}

export interface RecentProject {
  dir: string
  name: string
  opened_at: string
  /** The TERRA account it was opened under; absent with nobody signed in. */
  account?: string
  exists: boolean
}

/** A TERRA account, as terra-account's User. Each picture is a data URI. */
export interface AccountUser {
  id: string
  email: string
  display_name: string
  avatar_path?: string
  avatar_uri?: string
  cover_path?: string
  cover_uri?: string
  badge_path?: string
  badge_uri?: string
  created_at: string
  updated_at: string
}

export interface AccountState {
  /** The account signed in on this machine, or null when nobody is. */
  user: AccountUser | null
  /** Why the account folder could not be read, when it could not. */
  problem: string
}

export type AccountPicture = "photo" | "cover" | "badge"

export interface ActivityDay {
  /** The local calendar date, YYYY-MM-DD. */
  day: string
  count: number
}

export interface UnreadProject {
  dir: string
  name: string
  reason: string
}

export interface AccountProfile {
  projects: RecentProject[]
  /** The days with at least one answer or frame saved, from since on. */
  days: ActivityDay[]
  since: string
  /** The projects whose saves are missing from days, and why. */
  unread: UnreadProject[]
}

export interface ClimateSource {
  dataset: string
  version: string
  provider: string
  resolution: string
  attribution: string
  license: string
  status: string
  reason: string
}

export interface ClimateMeasurement {
  key: string
  label: string
  value: number | null
  unit: string
  period: string
  source: string
  reason: string
}

export interface ClimateSnapshot {
  frame_id: number
  revision: number
  recorded_date: string
  recorded_time: string
  date_source: string
  latitude: number | null
  longitude: number | null
  point_source: string
  km_stated: number | null
  km_reference: string
  km_zero: number | null
  point_uncertainty_km: number | null
  retrieved_at: string
  timezone: string
  status: string
  reason: string
  sources: ClimateSource[]
  measurements: ClimateMeasurement[]
}

export interface FrameClimateObservation {
  id: number
  frame_id: number
  revision: number
  snapshot: ClimateSnapshot
}

export interface NewProject {
  dir: string
  name: string
  source_path: string
}

export interface ExportResult {
  dir: string
  files: string[]
  layers: {
    layer: string
    records: number
    revisions: number
    without_position: number
  }[]
}

export type Allocation = "equal" | "proportional"

/** The project a second reading was made from. */
export interface Origin {
  dir: string
  name: string
  created_at: string
  annotator: string
  sample_id: number | null
}

export interface SampleDesign {
  layer: string
  kind: "sample" | "second_reading" | ""
  /** SQL condition on the layer's columns; "" for every record */
  condition: string
  /** "" for a simple sample */
  stratum_column: string
  allocation: Allocation | ""
  size: number
  per_stratum: number
  origin?: Origin | null
}

export interface Stratum {
  /** the column's value as text; "" for an empty value */
  value: string
  population: number
  drawn: number
}

export interface Sample {
  id: number
  design: SampleDesign
  seed: number
  population: number
  strata: Stratum[]
  created_at: string
  answers_before: number
  superseded_at: string | null
}

export interface Pace {
  timed: number
  median_seconds: number
}

export interface SampleState {
  sample: Sample | null
  /** the sample's records in their order */
  fids: number[]
  pace: Pace
}

export interface SecondReading {
  dir: string
  name: string
  layer: string
  size: number
}

export interface SecondReadingSource {
  records: number
  from_sample: boolean
}

export interface SecondReadingMade {
  dir: string
  name: string
  records: number
}

export interface AgreementLayer {
  layer: string
  records: number
  pairs: number
  agreeing: number
  share: number
  low: number
  high: number
}

export interface AgreementResult {
  dir: string
  files: string[]
  second: string
  layers: AgreementLayer[]
}

/* Video frames: internal/videoframe, internal/annotation/video.go, app_video.go */

export interface Reference extends Source {
  status: SourceStatus
  current_sha256: string
}

export type ReferenceName = "road" | "reserve" | "boundaries"

export interface VideoState {
  road: Reference
  reserve: Reference
  boundaries: Reference
  export_dir: string
  /** the road km of local km 0, used to turn a video's km into a point */
  km_zero: number
  km_zero_default: number
}

export interface NewVideoProject {
  dir: string
  name: string
  road_path: string
  reserve_path: string
  boundaries_path: string
  export_dir: string
}

/** The reference files where TERRA-unicef keeps them; the reserve is empty when several lists exist */
export interface UnicefFiles {
  road_path: string
  reserve_path: string
  boundaries_path: string
  export_dir: string
}

export interface Option {
  id: string
  label: string
}

export interface VideoLists {
  platforms: Option[]
  date_sources: Option[]
  precisions: Option[]
  km_references: Option[]
  mechanisms: Option[]
  surfaces: Option[]
  standing_water: Option[]
  rut_depths: Option[]
  vehicles: Option[]
  interventions: Option[]
  difficulty: Option[]
}

export interface Municipality {
  code: string
  name: string
  state: string
}

export interface MunicipalitySearch {
  matches: Municipality[]
  /** the text names a reserved municipality, which is never listed */
  reserved: boolean
}

export type Precision = "exact_km" | "stretch" | "municipality" | "unknown"

export interface Place {
  precision: Precision | ""
  /** the km the video gives, in the reference km_reference names */
  km: number | null
  km_reference: string
  stretch_from: string
  stretch_to: string
  lon: number | null
  lat: number | null
  municipalities: string[] | null
}

export interface GradeCount {
  grade: string
  count: number | null
}

export interface VehicleCount {
  kind: string
  /** for a vehicle stuck; a vehicle passing is counted grade by grade */
  count: number | null
  /** for a vehicle passing: how many got through at each grade */
  difficulty?: GradeCount[] | null
}

export interface FrameAnswer {
  /** YYYY-MM-DD or "unknown" */
  recorded_date: string
  /** HH:MM or "unknown" */
  recorded_time: string
  date_source: string
  place: Place
  mechanism: string
  surface: string
  standing_water: string
  rut_depth: string
  vehicles_stuck: VehicleCount[] | null
  vehicles_passing: VehicleCount[] | null
  /** legacy frame-level list; newer annotation formats derive it from stuck vehicles */
  interventions: string[] | null
  not_visible: string
  /** reports around the frame in the annotator's words; missing in frames saved before it existed */
  observations?: string
  /** image-pixel instances, versioned for safe project and export reading */
  annotations?: AnnotationSet | null
}

export interface Video {
  url: string
  platform: string
  published_as_shown: string
  /** YYYY-MM-DD or "unknown" */
  published_date: string
  file_sha256: string
  file_bytes: number | null
}

export interface VideoRow extends Video {
  id: number
  key: string
  created_at: string
  frames: number
}

export interface Site {
  id: number
  label: string
  created_at: string
  frames: number
}

export interface TestPeriod {
  in_test: boolean
  reason: string
}

export interface FrameState {
  site_id: number
  answer: FrameAnswer
  found: Municipality[]
  outside_boundaries: boolean
  road_km: number | null
  road_distance_km: number | null
  test_period: TestPeriod
  test_period_accepted_at: string | null
}

export interface FrameImage {
  path: string
  sha256: string
  bytes: number
  width: number | null
  height: number | null
}

export interface Frame extends FrameState {
  id: number
  video_id: number
  offset_s: number
  image: FrameImage
  blurred: boolean
  site_label: string
  annotator: string
  /** The TERRA account signed in at the save, or "" when nobody was. */
  annotator_account: string
  created_at: string
  updated_at: string
  revision: number
}

export interface FrameRevision extends FrameState {
  id: number
  frame_id: number
  revision: number
  annotator: string
  /** The TERRA account signed in at the save, or "" when nobody was. */
  annotator_account: string
  saved_at: string
  opened_at: string | null
}

export interface FrameDraft {
  frame_id: number | null
  video_id: number | null
  video: Video | null
  offset_s: number
  image_path: string
  blurred: boolean
  site_id: number | null
  new_site_label: string
  answer: FrameAnswer
  accept_test_period: boolean
  opened_at: string
}

export interface ResolvedPlace extends Place {
  found: Municipality[] | null
  outside_boundaries: boolean
  road_km: number | null
  road_distance_km: number | null
}

export interface FrameCheck {
  reserved: boolean
  place_error: string
  place: ResolvedPlace | null
  test_period: TestPeriod | null
}

export interface VideoRecords {
  videos: VideoRow[]
  sites: Site[]
  frames: Frame[]
}

export interface FileHash {
  name: string
  sha256: string
  bytes: number
}

export interface VideoExportResult {
  dir: string
  files: string[]
  frames: number
  sites: number
}
