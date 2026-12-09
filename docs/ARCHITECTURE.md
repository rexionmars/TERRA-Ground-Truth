# Architecture

TERRA Ground Truth is a local desktop application. A Wails v2 binary hosts a React page in the
system web view; the page calls Go methods through generated bindings. There is no server,
and the application sends network requests only to basemap providers and, when explicitly
requested for a saved frame, Open-Meteo and NASA Earthdata for climate estimates.

```text
┌──────────────────────────────────────────────────────────────────┐
│ Page: React 19, TypeScript, MapLibre GL 6 (frontend/)            │
│ record list · live map · two screenshot slots · form · settings  │
└───────────────┬───────────────────────────────┬──────────────────┘
                │ bound methods (JSON)          │ GET /project-images/…
┌───────────────▼───────────────────────────────▼──────────────────┐
│ Go shell: main.go, app*.go                                       │
│  internal/gpkg        the source GeoPackage, opened read-only    │
│  internal/annotation  the project folder: answers and screenshots│
│  internal/exports     CSV, GeoPackage and HTML exports           │
│  capture_darwin.go    screencapture -i, clipboard via osascript  │
└──────────────────────────────────────────────────────────────────┘
        tiles: Esri, EOX (from the page)   Google Maps: the browser
```

## The source GeoPackage

`internal/gpkg` reads a GeoPackage with `modernc.org/sqlite`, the pure-Go SQLite driver
the TERRA desktop application uses, so the binary needs neither cgo SQLite nor GDAL.

- **Read-only.** The file is opened with the URI `file:…?mode=ro`. A test checks that a
  write fails. Answers never go into the source file, which is often a generated result
  that its own repository forbids editing by hand.
- **Layers** come from `gpkg_contents` joined with `gpkg_geometry_columns` and
  `gpkg_spatial_ref_sys`. Each layer needs an `INTEGER PRIMARY KEY`, because answers are
  tied to feature ids. A layer that cannot be read is still listed, with the reason in
  `Layer.Problem`.
- **Geometry** is the GP header of OGC 12-128r19, section 2.1.3 (magic, flags, SRS id,
  optional envelope), followed by ISO WKB. `geometry.go` decodes every simple feature
  type in either byte order, accepts the EWKB Z/M/SRID flags some writers use, drops Z and
  M, and reads NaN coordinates as an empty point. Counts are checked against the bytes
  left before anything is allocated, so a corrupt blob fails instead of exhausting memory.
- **Coordinate systems.** Geographic systems are read as longitude and latitude without a
  datum shift. Between SIRGAS 2000 and WGS 84 the difference in Brazil is under a metre,
  below the precision of a CNEFE coordinate. Web Mercator is converted. Anything else,
  such as UTM, is refused with the `ogr2ogr` command that converts it.
- **Loading.** The open layer's table reaches the record list through a bound method:
  8 054 schools are read in about 45 ms and cross as 2.2 MB of JSON. Layers past 500 000
  features are refused. The map reads layers of up to 50 000 features whole, as GeoJSON
  from `/layer-geojson/<layer>` (`GeoJSON`, without the hidden columns, and with only the
  name column when the page asks with `?keep=`: 1.2 MB for the schools instead of
  4.7 MB). Larger layers, such as the 185 994 OpenStreetMap roads, are read for the area
  in view through the layer's R-tree, at most 4 000 features per request.
- **Order.** Layers are listed in the order of `gpkg_contents`' rows, the order the
  writer added them, which is also the order QGIS and TERRA show them in.
- **Nearest records.** `Nearest` reads a box around a point from each named layer, through
  the R-tree, and doubles the box (from 0.005° up to 2°) until the last record it returns
  is nearer than anything outside the box can be. On the CNEFE corridor file the six
  records nearest to a school, across schools and health facilities, come back in about
  1 ms.
- **SQL filter.** The list can be narrowed by a condition on the layer's own columns. It
  runs as `SELECT fid FROM layer WHERE <condition>` on the read-only connection, and a
  condition containing `;` is refused.

## The project folder

`internal/annotation` keeps one folder per project:

```text
annotations.sqlite
images/<layer>/<fid>/source-<UTC time>.png, reference-<UTC time>.png
exports/<local date_time>/
```

`annotations.sqlite` has six tables for points. Video projects have four frame tables from
schema version 5 (see "Video frames"). Version 6 adds
`annotator_account` to `annotation`, `annotation_history`, `frame` and `frame_history`
(see "The account"). Version 7 marks the versioned segmentation field in frame-answer JSON;
it changes no table, but keeps older builds from silently dropping annotations. Version 8
adds per-vehicle outcome metadata to that JSON and likewise keeps older builds from
silently dropping it. Version 9 adds recovery-vehicle links to that JSON; it also changes
no table, and older builds must not silently discard the relationship. Version 11 adds the
append-only `frame_climate` table, and version 12 adds `frame_image_history` for replaced
frame images. The complete schema is created for new projects and added by migrations:

| Table | Holds |
|---|---|
| `project` | key-value rows: schema version, name, creation time, the source file (path, SHA-256, size) and the settings as JSON |
| `annotation` | the current answer per `(layer, fid)`: category, `first_category`, reference label, the date of the reference imagery, notes, annotator, times, revision, and a snapshot of the record's id, name and position read from the GeoPackage at save time |
| `annotation_history` | one row per saved revision, with the screenshots current at that moment and `opened_at`, when the page opened the record before that save; triggers abort any `UPDATE` or `DELETE` |
| `sample` | one row per drawn sample: the design as JSON, the seed, the population, the strata with their sizes and the numbers drawn, when it was drawn, `answers_before`, and `superseded_at` once another replaced it |
| `sample_record` | the records of each sample, with their stratum and `draw_order`; triggers abort any `UPDATE` or `DELETE`, as they do for `sample` except for setting `superseded_at` once |
| `image` | one row per screenshot: path, SHA-256, size in bytes and pixels, origin (map, screen region, clipboard, file), capture time, for a map capture the date and source of the imagery at the record, and `removed_at` once it is no longer current |

Rules the code keeps:

- **A save that changes nothing adds nothing.** Any other save adds a history row and
  increments the revision. `first_category` is the first non-empty category ever saved,
  and it is never overwritten.
- **The snapshot comes from the file, not the page.** `SaveAnnotation` reads the record's
  id, name and position from the GeoPackage in Go, so an answer stays readable if the
  source later moves or changes.
- **Screenshots are never overwritten or deleted.** Files are created with `O_EXCL` under
  a name that holds the capture time in milliseconds. Replacing or removing a screenshot
  only sets `removed_at`.
- **The source is pinned by hash.** On open, the file at the recorded path is hashed
  again. A different hash or a missing file is shown in a banner. Relinking to a file with
  a different hash needs an explicit confirmation, and the previous source record is kept
  under a `source_before_<time>` key.
- **Categories in use cannot be removed.** A category that any current answer or history
  row uses can be relabelled but not deleted, since those answers would lose their meaning.
- **The date of the reference imagery** is stored as the reference map gives it: `YYYY`,
  `YYYY-MM` or `YYYY-MM-DD`, `not shown` when the map gave none, and empty when nobody
  wrote it down. Exports split it into a date and that status, so a reader of the CSV
  never meets the words in a date column.
- **Upgrades.** `project.schema_version` says which version wrote the file.
  `internal/annotation/migrate.go` lists the changes from each version to the next; they
  only add tables, columns and triggers. A new project is made at version 1 and taken
  through every change, so new and upgraded projects end with the same tables. Before an
  upgrade the database is copied to `annotations.schema-<n>.sqlite`. A project from a
  newer build is refused.
- **One connection.** The database is opened with `SetMaxOpenConns(1)`, because one person
  writes and SQLite serialises writers anyway. A transaction therefore holds the only
  connection, and code inside one must not call a method that opens another query.

Screenshots reach the page through a Wails asset-server middleware under
`/project-images/`, not through a bound method, which would carry them as base64 strings.
It is middleware, not `Handler`, because the single-page build answers every unknown path
with `index.html` before a `Handler` would be asked. `ImageFile` refuses any path outside
`images/`.

## Samples

A share of categories counted over whatever records were looked at describes those
records; drawn as a probability sample before the annotation, it estimates the layer's.
`internal/annotation/sample.go` draws and keeps samples.

- **The order is the list's.** `SeededOrder` is `seededOrder` of `lib/recordList.ts` step
  for step (mulberry32 on uint32, Fisher–Yates over the sorted ids), and the same vectors
  are tested on both sides. A simple sample is the first n records of the population in
  that order; a stratified one, the first n_h of each stratum. So the sample read in the
  list's random order is the order it was drawn in, and a filter on the sample does not
  reshuffle it.
- **Allocation.** Equal: the same number from every stratum, or all of a smaller one.
  Proportional: the total shared by stratum size, floors first and the rest by largest
  remainder, a tie going to the stratum listed first (strata are sorted by value). A
  column with more than 100 values is refused as a stratum column.
- **The population** is read in Go from the GeoPackage: every feature id of the layer for
  the order, and those the SQL condition keeps (through the read-only `FilterFIDs`), with
  the stratum column's value as text. The page gets the strata's counts and the sample's
  ids in order, not each record's stratum, so a stratum column hidden while annotating is
  not handed to it record by record.
- **Fixed.** A layer has one current sample (a partial unique index). Replacing it needs
  `replace` and sets `superseded_at` on the old one, whose rows stay. The seed cannot
  change once any sample exists: `UpdateSettings` refuses it.
- **What it says about itself.** `answers_before` counts the records of the layer that had
  a category when the sample was drawn, answers seen before the design was fixed. At
  export a record of the sample is answered, passed over (no category, before the last
  answered record in the sample's order) or not reached (after it). Passed-over records
  are the gap that can bias an estimate; not-reached ones only make it smaller.
- **Pace.** `LayerPace` takes, for each record, the first save with a category and its
  `opened_at`, and reports the median of the differences: a record left open over a break
  is one long time, not a slow annotator.

## Second readings

`internal/annotation/second_reading.go` makes a second reading project and
`internal/exports/agreement.go` compares one with the project it was made from.

- **Made from the first, not copied.** The new project gets the source path and hash, the
  categories, the layer settings (hidden columns included) and the seed, and no answers or
  screenshots. Its records are a sample of kind `second_reading`, whose design carries an
  `Origin`: the first project's folder, name, creation time, annotator and sample. They
  are the first k of `SeededOrder` over the first project's records with a category (of
  its current sample, when the layer has one), and the list shows them in that order
  ("Sample order"), so passed-over records mean the same as in any sample.
- **Recognised by name and creation time,** which a copy or a move of the first project
  keeps; a folder path would not survive one. The two must name the same GeoPackage hash,
  or feature ids could name different records.
- **Read, not written.** The comparison opens the second reading with `OpenReadOnly`
  (SQLite `mode=ro`), which does not upgrade it: a second reading from another version is
  refused with a message to open it once first.
- **First answers.** Each record is compared by `first_category` on both sides: those are
  the answers given without the other reading in view, and later revisions may follow a
  talk about the disagreements. Observed agreement has a Wilson interval; each category
  has its specific agreement, 2 n_cc / (n_c. + n_.c). Kappa is left out, and the confusion
  table carries what any coefficient is computed from.

## Video frames

A project of kind `video_frames` (the `kind` row of `project`; a project without one is a
project of points) annotates frames of public road videos instead of a GeoPackage. Its
`source` is empty and never opened. `internal/videoframe` holds the rules,
`internal/annotation/video.go` the storage, `app_video.go` the bound methods and
`pages/VideoPage.tsx` the page.

| Table | Holds |
|---|---|
| `video` | one row per video: `video_key` (`youtube:<id>`, or host and path), address, platform, publication date as shown and as YYYY-MM-DD, the hash and size of a saved copy; never changed or deleted |
| `site` | one row per physical place on the road; never changed or deleted. Frames at different points within the same km share a site, so its label is the km |
| `frame` | the current answer of a frame: its video, offset, current image (path, SHA-256, size, pixels), `blurred` (a CHECK keeps it 1), site, the answer as JSON (including optional versioned segmentations), the municipalities found, road km and distance, the test-years flag, its reason and when it was accepted; video and offset cannot change |
| `frame_history` | one row per saved revision, with the same answer JSON and `opened_at`; triggers abort any `UPDATE` or `DELETE` |
| `frame_climate` | append-only climate retrieval snapshots, each linked to a frame and the exact saved-answer revision it describes |
| `frame_image_history` | each replaced image version with `removed_at`; rows only receive additions |

- **References.** Places are checked against three files recorded in `video_settings`
  with their SHA-256: the road line (TERRA-unicef's `path_vertices.csv`), the reserve list
  and IBGE's zipped municipal boundaries. They are read once per open project (the 80 MB
  boundary file in about 0.8 s). A file whose hash changed is not read until it is
  relinked, with the previous record kept under `reference_before_<time>`: a place checked
  against another reserve list could let a reserved municipality through. On reading,
  every reserved code must be in the boundary file, so a point outside its polygons is
  outside the reserve.
- **Next video project.** The start page preselects reference paths and the export folder
  from the open video project, or from the last successfully created video project for
  the signed-in account (or guest) kept in machine-local storage. Defaults are not shared
  between accounts. The new project folder and name remain blank; the existing project
  folder is never reused.
- **The reserve is checked first.** `SaveFrame` resolves the place before it looks at the
  video, the site or the image, and a refused place returns `ErrReserved`, whose text names
  no municipality, with nothing written. Every listed municipality is checked before the
  coordinates, so a reserved one chosen is refused even when the point falls elsewhere. The
  page clears the place and takes no image until the place has passed. A saved frame that
  a later change would place in the reserve keeps its answer; removing it is left to a
  person, because the tool never deletes a frame.
- **Shapefiles** are read without GDAL (`internal/municipality`): the .shp polygon records
  and the .dbf columns CD_MUN, NM_MUN and SIGLA_UF, from inside the zip, with counts checked
  against the bytes left. A .prj that is not a GEOGCS is refused. A point is inside by the
  even–odd rule over every ring, which takes holes and islands.
- **A place's precision is the annotator's choice**, and every place field stays visible.
  An exact place carries the km the video gives and/or coordinates; the two places the
  video names ("Medicilândia sentido Uruará") may also be filled, as the direction of that
  point. For an exact km counted from Altamira, the project calibration locates it on the
  road line; if that point falls in a municipal boundary, its IBGE code is filled from that
  municipality. The direction names do not stand in for the municipality containing the
  point. The direction fields require a municipality selected from the open boundary list;
  unmatched text is not saved. A stretch keeps a km only as context and is never turned
  into a point by it; a place known only by its municipality has neither. Coordinates are
  stored only for an exact place. Changing the precision class never clears a field:
  `Place.Check` refuses a field the chosen class cannot take, and the form shows the class
  the filled fields suggest without overriding the annotator.
- **Local km calibration** (`annotation.VideoSettings.KmZero`) is the road km of local km 0.
  It defaults to 2 484.4, measured from the anchors Brasil Novo 46, Nova Fronteira 80,
  Medicilândia 90 and União da Floresta 120, and is recorded per project. A km counted from
  Altamira is added to it and `road.Line.PointAt` interpolates the position between the
  file's vertices; the inverse of `Locate`. The point belongs to the frame, resolved from
  its place, not to the site or the stretch. A site groups frames within one km, which is
  the ±1 km precision of an exact place.
- **Road km** (`internal/road`) is TERRA-unicef's: the nearest segment in its equidistant
  cylindrical projection (standard parallel 5.5° S, central meridian 50° W), the share along
  it clipped to the segment, and the km interpolated between the file's own vertex km. The
  file's km is used as given: measured again with the haversine formula it ends 3.3 km off.
  Against the km of the 14 159 CNEFE facilities of `cnefe_facilities_km.gpkg` the median
  difference is 0.03 m and the 99th percentile 0.15 km.
- **Test years** (`videoframe/testperiod.go`) follow TERRA-unicef's protocol of
  2026-11-19 and 2026-11-20. A frame is out of the test only when a rule says so: recorded
  before 2023 or after 2026, published before 2023 when the recording date is unknown, one
  of the three videos already seen, or recorded in 2024–2025 at road km 2,500–2,700 within
  25 km (the corridor's half-width) of the line. A frame of the test years needs the
  annotator's confirmation, kept as `test_period_accepted_at`.
- **The blur tool** (`pages/FrameWorkspace.tsx`, `lib/blurRegions.ts`) blurs faces and
  plates in a frame's image from the workspace's `Blur faces` tool (`F`). Each
  rectangle dragged over the picture is drawn down to 8 px on its longest side and back up
  with smoothing, which leaves no feature to read back, as a blur filter of a few pixels
  might. Pending rectangles are pixelated on the canvas with a dashed outline; nothing is
  written until Apply. The result goes to Go as a PNG and is kept in the application's
  cache folder (`SaveBlurredImage`). On save, a new frame stores that image; correcting a
  saved frame stores a new image version and records the replaced path and `removed_at` in
  `frame_image_history`, without overwriting or deleting the old file. The annotator must
  confirm the new image is blurred before saving it.
- **The frame inspection form** (`components/FrameForm.tsx`) gives the video image its own
  main pane and keeps place, recording and climate, and road observations in a single
  scrolling inspector beside it. Recording date and time are grouped separately from
  climate retrievals, so reanalysis values are not mistaken for what the video shows. A
  test-period confirmation stays with recording details rather than spanning the form
  footer. A compact summary below the image shows recording time, road labels and the
  segmentation count. Missing required inputs are marked at their fields; vehicle
  assessment requirements are marked in the image workspace. The image preview scales to
  560 CSS pixels high, and saved images use a solid frame rather than a drop-zone border.
- **The workspace** (`pages/FrameWorkspace.tsx`) opens from the frame's image. It draws the
  classes of the field sheet grouped, with a hue per group and a tone per class; vehicles
  include ATVs and people have their own group. Every mark carries a label with its id and
  class, and each mark is an instance with an id the frame never reuses. A polygon, box or
  mask is kept in image pixels, so it stays on the same ground at every zoom; the brush's
  on-screen cursor matches its stroke width, a brush stroke joins the selected mask of its
  class, the eraser removes from the mask under it, and geometry is removed with Delete.
  Undo and redo step through a history of the instances, and a hidden class keeps its marks
  but neither draws them nor takes a pointer. The blur tool holds the other tools while a
  region is pending, and a new image of the same size keeps the viewport, so marks stay on
  their ground. Returning to the form overlays the visible marks on the image preview and
  keeps them in the form draft. Saving stores `annotations` in the answer JSON: format
  version 1 holds each instance's class and image-pixel polygon, box or brush strokes;
  version 2 can also hold a vehicle's stuck/passing outcome, passing difficulty, and one or
  more recovery interventions for a stuck vehicle; version 3 can link a stuck vehicle to the
  segmented vehicle that pulled it. Right-clicking any segmented instance opens its delete
  and deselect actions; right-clicking a vehicle also opens its outcome and recovery choices.
  An ATV cannot be linked as pulling a loaded truck; other vehicle pairs are not restricted.
  Each `frame_history` answer retains that revision's set, and opening a saved frame
  restores its instances and assessments.
- **The form in progress** (including unsaved segmentations) is written to `frame-draft.json` 0.4 s after each change, through
  a rename, and read when the page opens; the page writes nothing until it has read it, so
  a draft that could not be read is never replaced by a blank form. Before writing,
  `WriteFrameDraft` takes the place out when anything of it, finished or not, points at a
  reserved municipality (`TouchesReserve`: a code, a point, or, for a place that may be a
  stretch, an end typed as a reserved name; the two names of an exact place give its
  direction and are not the place), or when the reference files cannot be read to check it.
- **Observations** are a second free-text field of the answer, up to 4 000 characters:
  what the video reports around the frame (a fall, how the stretch is described), in the
  annotator's words. They live in the answer's JSON, so frames saved before them read as
  empty and the schema did not change; `frames.csv` and `frame_history.csv` carry them in
  `observations`.
- **Climate and environment** are separate metadata observations, never visual annotations.
  A retrieval is available only for a saved frame whose place resolves to a point: its
  coordinates, or a km counted from Altamira through the project's local-km calibration,
  with a known recording date. The platform publication date alone is not used. Each
  attempt is kept with its own observation id and the frame revision, including unavailable
  values and their reasons. The snapshot records the point, `point_source` (coordinates or
  `km_from_altamira`), the km and calibration used, and the point's uncertainty (0 for
  coordinates, 1 km for a km). The saved frame's form and workspace both expose the
  retrieval controls; an unsaved frame cannot have a climate observation linked to it. The
  interface reuses the latest observation after later saves only when recording date, time,
  date source and resolved point still match; it marks the source revision. A change to
  those inputs requires a new retrieval.
  The interface sends the location and recording date to Open-Meteo and NASA Earthdata only
  after the annotator asks for a retrieval; the Earthdata token is sent only to NASA and
  remains in the operating system credential store.
  - Open-Meteo Historical Weather API supplies ERA5-Land hourly air temperature, relative
    humidity, precipitation, rain, wind speed and top-layer soil moisture. When the video
    time is unknown, the recorded local day's hourly temperature, humidity, wind and soil
    moisture are averaged, precipitation is summed, and the maximum hourly rain rate is
    kept. Such values are not represented as conditions at a specific instant.
  - NASA Harmony supplies GPM IMERG Final V07 `Grid/precipitation` at 30-minute intervals.
    CMR defines the variable in mm/h, so each rate is multiplied by 0.5 h and summed into
    complete local calendar days. Antecedent windows cover the 1, 2, 3, 5 and 7 complete
    days before the recording date, excluding the recording day. `days_since_rain` uses a
    threshold of 1 mm/day and a maximum 30-day lookback; it is unavailable if the recent
    daily series is incomplete or no qualifying rain occurred in that period. Harmony's
    Giovanni time-series service returns CSV through an asynchronous job; the client polls
    the job status and downloads its data link before parsing the CSV.
- **Vehicles** are assessed per segmented instance. Passing instances take one difficulty
  grade; stuck instances take one or more recovery interventions (for example, gravel added)
  and can link the vehicle that pulled them. A linked tractor derives `towed_by_tractor`;
  another linked vehicle derives `towed_by_vehicle`. The workspace shows the scene's class
  counts, outcomes, recovery links and methods. Counts and the frame-level intervention
  columns in exports are derived from those instances. Older answers without per-instance
  assessments retain their existing grouped vehicle fields.
- **Exports** (`exports/video.go`) carry no time of their own: the GeoPackage's
  `last_change` is the latest save of a frame, and the sidecar has no date, so the same
  project exported twice gives the same bytes. Every GeoPackage column is TEXT, as in the
  CSV, so an empty cell stays empty. A frame or site whose place is not exact has an empty
  geometry. `frames.csv` and the frames layer of `video_frames.gpkg` have an
  `annotations_json` column for the current set; `frame_history.csv` carries that column for
  each revision. `frame_climate.csv` is separate and keys each measurement or unavailable
  result by observation id, frame id and frame revision; it also carries retrieval date,
  period, source, provenance, the resolved point and its source, and the reason a value is
  missing. An empty value means the frame has no segmentation.

## The account

The account is the one TERRA's applications share, kept by the module
[`github.com/rexionmars/TERRA-account`](https://github.com/rexionmars/TERRA-account), which
`go.mod` requires at a tagged version. Where it is changed too, a `go.work` that is not
committed puts the checkout beside this one, `../TERRA-account`, in its place. Its folder is `TERRA-Account` under the user's configuration
folder, never `TERRA`, which a disk that ignores case reads as TERRA Earth Observation's
`terra`. `app_account.go` holds the bound methods.

The optional NASA Earthdata user token is not an account field. It is stored in the
operating system's credential store, keyed by the signed-in TERRA account id; it is never
written to the account folder or a project, and the interface only receives whether one is
configured. Earthdata user tokens expire after 60 days.

- **Read again at each call.** `account.Store.Current` reads `session.token` every time, and
  the page asks again when the window comes back to the front (`AccountProvider`), so a
  sign-in or sign-out made in TERRA Earth Observation is followed here. Nothing caches who
  is signed in.
- **The account and annotator on a save come from Go.** `Draft.Account`,
  `Draft.Annotator`, `FrameDraft.Account` and `FrameDraft.Annotator` are tagged `json:"-"`:
  the page cannot supply either value. `SaveAnnotation` and `SaveFrame` set the account id
  and profile display name together from the account folder at the moment of the save.
  With nobody signed in both values are empty; older rows are never filled in after the
  fact. If the account folder cannot be read, saving returns the reason rather than
  recording an anonymous identity.
- **The profile is the annotator.** New answers and revisions record the signed-in TERRA
  profile's display name and id. The old project `settings.annotator` value is retained
  when reading existing projects for compatibility, but is no longer used for attribution
  or editable in the interface. New projects do not ask for a separate annotator name, and
  the operating-system username is never used. The interface shows the profile name only
  when its id matches the saved id; an older save without an account id is never attributed
  to the currently signed-in user. Creating a second-reading project also takes its
  annotator name from the profile in Go, not from a field in the page.
- **The account's projects** are kept in the same `recent.json` as before, each entry with
  the account it was opened under (`""` for nobody). Those opened with nobody signed in
  are kept to twelve; an account's are all kept, since its profile counts their saves.
- **Activity** is counted by `annotation.AccountSaves`, which opens each of the account's
  projects read-only, never upgrades one, and counts its history rows with the account's
  id. A project it cannot read is returned with the reason, not counted as zero.
- **A folder that cannot be opened** (one written by a newer format, say) leaves the
  application with nobody signed in and the reason in Settings › Profile and in the
  application's menu. Saves are refused while the account state cannot be read, since the
  row would otherwise claim nobody was signed in.

## The page

State lives in `pages/AnnotatePage.tsx`. Logic that does not need React is in `lib/` and
tested with Vitest.

- **Record list** (`lib/recordList.ts`). Search ignores accents and case and reads only the
  columns that are not hidden. The random order is a Fisher–Yates permutation of every
  feature id of the layer, sorted first and drawn with mulberry32 from the project's seed,
  so a filter narrows the order without reshuffling it, and the same seed gives the same
  order on any machine.
- **Hidden columns** are left out of the header, the list, the attribute table, the search
  and the map picture. They remain in the GeoPackage and in every export.
- **Map** (`components/MapView.tsx`), built to behave like TERRA's. MapLibre with
  rotation and pitch disabled, so north is always up, and with its drawing buffer kept,
  so the canvas can be read for a picture at any moment.
  - Every drawn layer is one GeoJSON source given its URL, so MapLibre parses it in its
    worker; TERRA measured a 12 s freeze when a large layer was handed over as an object.
  - Colours are given out in turn, in file order, from the Okabe and Ito palette without
    black (`lib/palette.ts`), as TERRA does, so a file shows the same colours in both.
  - Points have a radius of 4.5 px, and 7 px for the open record (feature state
    `picked`); a record with an answer has a white ring (feature state `categorized`).
    The open record also carries the crosshair, drawn on a canvas so the picture can
    draw the same mark.
  - The pointer is tested against points and lines within 5 px, records first. Hovering
    shows the name and the layer; pressing a record opens it; pressing anything else
    shows its attributes; a right-click copies "lat, lon".
  - A record is shown at zoom 16 when the map is further out than zoom 13, and at the
    reader's zoom otherwise. At 16, with 256 px tiles, MapLibre asks Esri for level 17,
    the finest level its imagery has at Humaitá, Apuí and the Miguel Gustavo agrovila;
    the previous default of 18 asked for level 19 and drew level 17 enlarged four times.
  - Raster tiles appear without the 300 ms fade, and a bar along the top of the map
    shows from `dataloading` until `idle`, after 120 ms so that cached tiles do not flash
    it.
  - Raster tiles are loaded as image elements (`refreshExpiredTiles: false`), not with
    `fetch`. MapLibre runs at most 16 image requests at once and frees a place only when a
    request settles; a flight cancels dozens of them. In headless WebKit the `fetch`
    path left 61 failed requests after one 32 km flight and the image path none. The
    packaged application once showed a black map with the loading bar on after such a
    flight, which this was changed for; headless WebKit, served over http rather than
    `wails://`, did not reproduce it.
- **Page log** (`lib/pageLog.ts`, `app_pagelog.go`). Uncaught errors, map errors, tile
  errors (counted, written every 10 s) and a map still loading after 20 s, with the state
  of every source's tiles, are appended to `~/Library/Logs/TERRA-Ground-Truth/page.log`. The
  web view's console cannot be opened in the packaged application; this file can be
  read after a failure.
- **Basemaps** (`lib/basemaps.ts`) all serve CORS headers, without which the canvas could
  not be read. Where Esri World Imagery has no imagery at a zoom, it answers with a grey
  "Map data not yet available" tile. At Humaitá (AM) its finest level is 17, and levels 18
  and 19 are that grey tile. Esri is therefore drawn as three stacked sources: level 15
  plain, then levels up to 17 and up to 19 with `blankTile=false`, which turns a missing
  tile into a 404 and lets the level below show through, enlarged.
- **Map picture** (`lib/capture.ts`). The map canvas is copied and, under it, a white strip
  is drawn: the record's name; its layer, fid, id and information columns; its position;
  the basemap, zoom, "north up" and capture time; a legend with the marks in view; and a
  scale bar of 1, 2 or 5 × 10ⁿ metres, computed from the zoom and the latitude for 512 px
  tiles. Every line comes from the record and the map state; none is typed. The strip is
  white with black text, so the picture prints and reads in grey.
- **Pasted location** (`lib/coordinates.ts`). The parser reads Google Maps' "lat, lon",
  decimal commas, degrees, minutes and seconds with English or Portuguese hemispheres, and
  Google Maps links, preferring the place's pin (`!3d…!4d…`) to the map centre (`@…`).
  Numbers without hemispheres are latitude first. When that reading falls outside the
  layer's extent (padded by 1°) and the reversed one falls inside, the pair is reversed and
  the page says so. Distances are great-circle distances on the IUGG mean radius, within
  0.5 % of the ellipsoid's.
- **The record at a pasted location.** The nearest record is looked up in Go across the
  open register: the open layer and every point layer whose identifier column has the
  same name (`schools_cnefe` and `health_cnefe` share `cnefe_id`). A record within 1 m is
  the record the coordinate was copied from, and it is opened, switching layer when it is
  in another. Anywhere else the map flies to the place in 800 ms, marks it, and a note
  gives the nearest record and the distance from the open one; the mark belongs to the
  open record and goes when another opens. Layers of another source are neither searched
  nor drawn by default: an OpenStreetMap school 30 m away would tell the annotator what a
  hidden `matched` column holds.
- **Layer tables are kept.** Each layer's table is kept in the page once read, and the
  register's other layers are read in the background after the open one, so a record of
  another layer opens in about 0.2 s instead of the seconds a fresh read took. Answers
  are summarised for every point layer at the start, for the rings on the map.
- **Keyboard.** One `keydown` listener reads the latest handlers through a ref. `⌘V`
  outside a text field reads the clipboard text first: coordinates move the map, and
  anything else is taken as an image for the active slot.

## The date of the imagery

The tiles of Esri World Imagery carry no date, and the same place can show a 2025 image at
one zoom and an undated 15 m mosaic at another. `internal/imagery` asks the Citations
layer (id 4) of the World Imagery MapServer for the sources drawn at the open record. Each
comes with `SRC_DATE` (YYYYMMDD), the sensor, the resolution, the provider and the tile
levels it is drawn at (`MinMapLevel`, `MaxMapLevel`, in 256 px tiles). At Humaitá, AM, in
November 2026 the answer was WorldView-3 at 0.31 m from 2025-04-14 for levels 12 to 17,
and Earthstar's TerraColor at 15 m, without a date, for levels 0 to 11.

`lib/imagery.ts` picks the source the map draws: MapLibre counts zoom in 512 px tiles and
rounds a raster source's level, so at zoom z it asks for level round(z + 1); above the
finest level it enlarges that level, so a level past every range is the finest source. The
legend shows the result for the zoom in view; a capture asks again for its own zoom and
keeps the date and source in `image.imagery_date` and `image.imagery_source`. When Esri
does not answer, the legend and the capture strip say so with the reason, and the columns
stay empty.

## The interface's design

The interface takes TERRA's design system, so the two applications read as one family.
The dark theme's ramp, roles, type scale and radii (`src/index.css`), its button heights and
dialog (`components/ui.tsx`), its icons (`components/icons.tsx`: KDE's Breeze glyphs,
LGPL-3.0-or-later, and TERRA's line icons) and its three faces (Exo 2 for headings, Inter,
JetBrains Mono for figures) are copied from TERRA's `frontend/src/index.css` and
`docs/DESIGN.md`. The primary accent is blue here; the amber warning remains reserved for
warnings. Other token changes are made in TERRA first and copied here, except the greys,
which are tried here first: a warm neutral ramp with a panel ground of RGB 17 17 17
(`src/index.css`). The corner messages (`Toast` in `components/ui.tsx`) are compact status
cards with a labelled icon, a narrow tone-coloured edge and a dismiss control; reduced
motion disables their entrance animation. The fonts are bundled from `@fontsource-variable`;
climate requests are made only when an annotator explicitly asks for them.

- **Window.** The title bar is hidden on macOS (`main.go`), as TERRA's is. The window
  opens maximised, the green button's zoom, which keeps the menu bar and the Dock in reach
  and gives the image and the answers the width the layout was drawn for; fullscreen would
  hide both. The page draws TERRA 0.10's frame (`components/WindowFrame.tsx`): a frame of
  the window's ground (`app`, #0C0E12) around one card a step lighter (`field`, #171717),
  8 px at the top, the right and the foot, with the rail as its left side. The frame
  reaches 32 pt down into the card's top corners, in TERRA's construction
  (`lib/frameCorners.ts`, copied with its tests): sides falling at 60 degrees, a convex
  corner at the foot and a concave fillet at the top. The left piece holds the traffic
  lights on its centre line, 16 pt down; the right one holds the path: the mark and the
  name, which open the application's menu (the TERRA account and Settings), then the
  project, whose menu holds the project's actions, lists the recent projects and closes
  this one, then the place, the layer with its own menu or "Video frames". The menus are
  TERRA's (`components/Menu.tsx`). The card's content starts below the pieces; the band
  above it, the frame's edge and the pieces move the window. On a project's page, whose
  card holds only panels, the panels lie edge to edge from the card's top edge with a
  hairline between neighbours (`.card-panels` in `src/index.css`), tried here before
  TERRA, whose panels keep 8 px between and around them. The pieces then reach over the
  ends of the top row; its headers move the window in place of the band and pad their
  content clear of the pieces (`components/CardTopRow.tsx`, from `leftPieceExtent` and
  `rightPieceExtent` in `lib/frameCorners.ts`). The start screen and Settings keep the
  band and the 8 px.
- **Rail.** TERRA's rail (`components/Rail.tsx`, ShellRail there): where a reader can go,
  as against what can be done where they are. The places are Projects (the start screen)
  and the open project, and at the foot the account, a 28 px square with the photo or the
  initials, which opens Settings. 52 px of round glyphs on the frame's ground, 208 px with
  their names when the control at its foot shows them; the choice is kept in the browser's
  storage. The place the reader is at takes a raised ground, not the accent, which the
  palette spends on what can be acted on.
- **Places.** `App.tsx` holds where the reader is (`components/Navigation.tsx`). The open
  project's page stays mounted while the reader is at another place, so the map, the
  record and the form are as they were. The projects and Settings are a window of their
  own over it in the same frame, and the page under them is hidden and inert, so neither a
  press nor a key reaches it. Go opens a project in the same call that closes the one open,
  so before the start screen or the profile opens another, the page of points saves the
  answer being edited (`useBeforeLeave`), and nothing is opened when that save is refused.
- **The project's actions** are in its menu in the path: Sample, Second reading, Export and
  Project settings; for video frames, Files and Export. Sample, Export and Files are drawn
  in TERRA's line grammar (`components/icons.tsx`). How far the annotation has gone, which
  the bar used to carry, is at the foot of the records panel.
- **Settings** (`components/SettingsScreen.tsx`) is TERRA's: a column of pages, for now the
  Profile alone, the TERRA Open Initiative support card at the foot of the column, and the
  page beside it. The profile is TERRA's (`components/ProfileSection.tsx`):
  a banner on one of TERRA's scenes (`lib/orbitScenes.ts`, its files copied into
  `public/terra-catalogue` with their credits) or on the account's own cover, chosen per
  account and kept in the browser's storage, with the photo and the name on the page's
  ground where it rises into the banner (`components/TabbedBanner.tsx`, `risingTab` in
  `lib/frameCorners.ts`); then the identity, the year's saves and the latest projects, in
  TERRA's setting cards (`components/SettingGroup.tsx`). With nobody signed in, the profile
  signs in or registers.
- **The mark** (`public/app-mark.png`) is the application's own, not TERRA's, in TERRA
  EO's rounded-triangle mission patch: the same triangle, bands, corner radii and faces,
  rebuilt with the parameters of TERRA EO's patch (a grey contour, a dark band, a fillet, a
  dark interior, flat fills). Its greys are not TERRA EO's blue-greys:
  each keeps the OKLCH lightness of TERRA EO's grey at its depth, in a warm neutral (OKLCH
  hue 106.5, chroma 0.002), and the fillet round the scene is the accent, as the ring of
  the slot a paste goes to is. Where TERRA EO has EARTH and OBSERVATION on the sides,
  GROUND runs up the left and TRUTH down the right, with TERRA along the base. The scene is
  a dirt road running through a field of crop rows to the forest's edge at night, and, at
  the apex, TERRA EO's satellite, whose cone of view falls on the road. Nothing crosses the
  frame. Its source is
  `docs/img/mark/terra-ground-truth.vectorcraft`, a VectorCraft document with two
  artboards: the patch, with the words in Exo 2 outlines on the band, and the icon, without
  words, with TERRA EO's icon frame (a 22 px band) and a larger scene. The mark is the icon
  artboard exported by VectorCraft at 2000 px, cut to its visible content, centred on a
  transparent square and reduced to 96 px by area averaging, three times the 28 px it is
  drawn at. TERRA's mark (`public/terra-logo.png`) is no longer drawn.
- **Over the map.** The location field, the legend, the column of map buttons with its
  panels (`components/MapTools.tsx`), and MapLibre's credit and scale are TERRA's map
  material, `.map-chrome`: ink at 0.82 behind a blur, the ground dimmed to 0.7 first, which
  TERRA measured to hold secondary text at 4.71:1 over bright imagery.
- **Colour.** The accent (#FC6F20) marks controls and the active state, and is never small
  text: the quiet tone (#FF7428) is. The colours of layers and categories stay Okabe and
  Ito's, since they answer to the data; a category is a swatch beside its name, never a
  ground for text.
- **Cascade.** `.field-input`, `.eyebrow`, `.telemetry` and `.map-chrome` are in Tailwind's
  components layer, so a utility at the call site overrides them. In TERRA they are
  unlayered and beat every utility.
- **Icons.** The markup object of each icon is made once. React 19 compares
  `dangerouslySetInnerHTML` by identity, and a new object on each render rewrites the svg's
  children; a render between a press and its release then removed the path the press began
  on, and the button never received the click.
- **Application icon.** The icon artboard of the mark's document, the same 2000 px export,
  on a dark tile (#181818): the triangle with 80 px of the export around it on every side,
  fitted to 790 px inside the tile, so the triangle is about 724 px wide and its base clears
  the tile's rounded corners, which cut it at 790 px. `build/appicon.png` keeps Apple's
  macOS grid (an 824 px tile with a corner of 185 px in a 1024 px canvas, with its own
  shadow), because `wails build` makes the `.icns` from it as it is, and a shape outside
  that grid is put on a grey tile by macOS 26; this is why the icon keeps the tile that
  TERRA EO's triangle icon does without. `build/windows/icon.ico` is the tile alone,
  without the margin or the shadow, which Windows icons do not have, as PNG entries at 16 to
  256 px; `wails build` only makes that file when it is missing, so it is made again with
  every change. At 16 px the satellite does not read; the triangle, the field and the road do.
  `build/appicon.vectorcraft` and `build/appicon.svg` are an earlier icon, a pin with a
  check mark over fields.
- **Not taken.** TERRA's light theme, its pointer set and its splash, and TERRA Sim's
  translucent window: the window is opaque, its ground drawn before the page
  (`BackgroundColour` in `main.go`).

## Screenshots of other windows

On macOS, `CaptureScreenRegion` hides the window, waits 250 ms for it to leave the screen,
and runs `/usr/sbin/screencapture -i -x -o`. Escape cancels without writing a file.
`PasteImage` asks AppleScript for the clipboard as `«class PNGf»`, which converts the PNG
or TIFF that a screenshot or a browser leaves there. On other systems both report that a
file must be dropped or chosen instead.

Google Maps is opened in the browser through its documented Maps URLs, which need no key.
Its tiles are never loaded inside the application: Google's terms do not allow them in
another application's map.

## Exports

`internal/exports` writes a new folder for every export, so an earlier export that a result
was computed from is never overwritten:

- **`annotations_<layer>.csv`:** one row per record with an answer or a current screenshot,
  with the source attributes as `gpkg_<column>`.
- **`history_<layer>.csv`:** every revision, in the order saved.
- **`annotations.gpkg`:** one `<layer>_annotations` point layer per annotated layer. It
  carries the GeoPackage metadata tables the standard requires, and GDAL opens it.
  Source columns whose names collide with the answer's fields are written as
  `gpkg_<column>`.
- **`estimates_<layer>.csv`** and the report's tables: the share of each category over the
  answered records of the layer's current sample, by current answer. A simple sample's
  share has the Wilson score interval (checked against R's `prop.test(correct = FALSE)`).
  A stratified sample gives each stratum's share with Wilson and the population's as
  `sum W_h p_h`, `W_h = N_h / N`, with variance
  `sum W_h^2 (1 - n_h/N_h) p_h (1 - p_h) / (n_h - 1)` and a normal 95 % interval. That
  interval is not computed, with the reason written beside it, when a stratum has fewer
  than two answers or when every stratum's share is 0 or 1, where it would have no width.
  The report says how many records of the sample are answered, passed over and not
  reached, since the estimate takes the unanswered ones to be like the answered ones of
  their stratum. Without a sample the shares describe the answered records only and carry
  no interval.
- **Agreement** with a second reading goes to its own new folder,
  `exports/<date_time>_agreement/` (see "Second readings").
- **`report.html`:** every record grouped by category, with its two screenshots side by
  side. Image paths are relative to the export folder, so the page keeps working as long
  as the project folder is moved whole.

## Cross-language contracts

- **Go and TypeScript.** `frontend/src/lib/types.ts` mirrors, by hand, the JSON tags of the
  Go structs the bound methods return, and `lib/api.ts` is the only module that casts the
  generated bindings to those types. A change to a JSON tag changes both sides in the same
  commit; nothing checks the two against each other automatically yet.
- **Names the generator cannot take.** Wails emits one TypeScript namespace per Go
  package, and each Go type becomes a class in it. That is why the export package is
  `exports` (`export` is a reserved word in TypeScript), and why the per-record type is
  `annotation.Entry`: a class named `Record` would shadow TypeScript's own `Record<K, V>`
  inside the generated namespace.
- **MapLibre's stylesheet.** It is not in a cascade layer, and Tailwind 4's utilities are,
  so MapLibre's `.maplibregl-map { position: relative }` beats a Tailwind `absolute`. The
  map container is positioned with an inline style for that reason.
- **MapLibre's worker.** MapLibre looks for its worker beside its own module. Under Vite's
  dev server that file is missing from the optimised dependencies, and in the packaged
  application the page is served over `wails://`, so `new Worker("")` loads the page
  itself. Nothing reports either: raster tiles are read on the main thread and draw,
  while every GeoJSON source stays loading forever and the map never becomes idle.
  `lib/maplibreWorker.ts`, imported first in `main.tsx`, hands MapLibre the worker that
  Vite bundles with `?worker&url`, the fix the TERRA application uses.
