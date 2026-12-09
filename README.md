<p align="center">
  <img src="docs/img/mark/terra-initiative.png" alt="TERRA Open Initiative" width="180"><br>
  An independent, nongovernmental initiative dedicated to the development of scientific research and tools for Earth Observation and Remote Sensing.
</p>

# TERRA Ground Truth

A desktop application for checking the points of a GeoPackage against current imagery,
one record at a time. It was written to check the schools and health facilities of the
CNEFE, the address register of the 2022 Brazilian census (IBGE), along the BR-230
(Transamazônica), where a point registered as a school can turn out, on current imagery,
to be a restaurant, an empty lot or an abandoned building. For each record it keeps

- a picture of what the layer says, at the point it says it (the map on the left,
  captured with the record's name, code, coordinates, basemap, date and a scale bar), or a
  screenshot of QGIS;
- a screenshot of what Google Maps or Street View shows at the same coordinates;
- what is really there, as one of the project's categories, the label Google Maps gives
  the place, and notes.

The GeoPackage is opened read-only and never written. Answers and screenshots go to a
project folder of their own.

![TERRA Ground Truth with an Indigenous school of the CNEFE open: the record list on the left, the live map and a satellite reference in the center, and the answer form and attributes below](docs/img/map-note.png)

*An Indigenous school in Cujubim (AM). The record list, live map,
satellite reference and answer form use the current TERRA Ground Truth interface.*

![TERRA Ground Truth's video-frame form: the frame list on the left, the road image in the middle, and the place and road-condition answers on the right](docs/img/video-frame-note.png)

*A frame of a video under the test-year rule. The form keeps the place, frame date, road
conditions, vehicles, interventions and observations separate.*

Wails v2 (Go) with a React, TypeScript, Vite, Tailwind and MapLibre frontend, the same
stack as the TERRA desktop application. GeoPackages are read in Go with the pure-Go SQLite
driver; GDAL is not needed.

## Build and run

Go 1.26, Node 20.19 or later (Vite 7 needs it), and the Wails CLI v2.13.0
(`go install github.com/wailsapp/wails/v2/cmd/wails@v2.13.0`). The account module,
[TERRA-account](https://github.com/rexionmars/TERRA-account), is a private repository that
Go fetches with git: the machine needs read access to it and
`go env -w GOPRIVATE=github.com/rexionmars/*`. To change it together with this application,
clone it beside this folder and add a `go.work`, not committed, that uses both (its README
shows one).

```sh
wails build                  # build/bin/TERRA Ground Truth.app
wails dev                    # development, with the frontend reloading
open -a "build/bin/TERRA Ground Truth.app" --args /path/to/project-folder   # open a project directly
```

Started without a folder, the application opens the project used last and goes straight
to its annotation page. The window is drawn as TERRA's: a frame around one card, with the
path (the application, the project, the layer) in its top right corner and the rail down
the left. The rail holds the places, as TERRA's does: **Projects**, the start screen, and
the open project; at its foot, the control that shows their names and the account, which
opens **Settings**. The project's page stays as it was while another place is open over it.
The project's name in the path opens what is done with it (**Sample…**, **Second
reading…**, **Export** and **Project settings…**; **Files…** and **Export** for video
frames), the list of recent projects and **Close project**, which returns to the start
screen. When that project's folder has moved, the start screen comes up instead. The
application's name in the path opens the TERRA account (see below) and Settings, which
holds the profile.

The application was called TERRA Notation until version 0.1.0, and TERRA Point Check until
2026-11-26. Project folders made under either name open unchanged. The list of recent
projects carries over from both; the page log, the kept video frames and the page's own
storage (the basemap, the zoom, the last record) move from TERRA
Point Check's folders the first time TERRA Ground Truth starts. macOS asks once more for
Screen Recording permission after each rename, since the permission belongs to the
application's identifier, which changed with the name (`build/darwin/Info.plist`).

## The account

The account is TERRA's, shared with TERRA Earth Observation on the same computer: one
email and password for both, and signing in or out in either signs in or out of both. It is
optional. With nobody signed in, the application works as it always has.

It is kept in `TERRA-Account` under the user's configuration folder
(`~/Library/Application Support/TERRA-Account` on macOS): the email, the display name, the
password as a bcrypt hash, the photo, the cover and the badge of an institution. Nothing of
it leaves the computer. The account at the foot of the rail opens Settings on the profile,
in TERRA's form: a banner on one of TERRA's scenes or on a cover of one's own, the photo,
the badge and the name, then the identity, the year's saves and the latest projects. With
nobody signed in, the profile signs in or registers. The menu under the application's name
in the path holds the same.

Signed in:

- each answer and frame saved records the account's id beside the annotator's name, which
  is still the project's setting; the name offered for a new project is the account's;
- the start screen lists the account's own projects, those opened or created while it was
  signed in on this computer;
- the profile shows the account's projects and its saves per day over the last year,
  counted from those projects' history. A project that cannot be read is listed with the
  reason, rather than counted as one with no saves.

The account is read again each time the window comes back to the front, so a sign-in made
in TERRA Earth Observation shows here.

## Working through a layer

1. **New project**: choose the `.gpkg`, a folder for the project, a name and the
   annotator's name. Every point layer can be annotated; the other layers (roads, the
   corridor, Indigenous lands, OpenStreetMap facilities) can be drawn on the map from its
   layers button.
2. Pick the layer in the path at the top right, where its name follows the project's
   (`schools_cnefe`, `health_cnefe`). The list on the left can be
   searched (accents ignored), filtered by category, by "without a reference screenshot", or
   by an SQL condition on the layer's own columns (`matched = 0 AND distance_to_road_km > 5`),
   and ordered by feature id or in a random order drawn from the project's seed.
3. **Draw a sample** (Sample, in the project's menu) before looking at the records, when the shares
   of categories are to be estimates for the layer. Choose the population (every record, or
   an SQL condition), and either a number of records or a column to stratify by, with the
   same number from each stratum or a total shared in proportion to their sizes. Preview
   shows each stratum's size and what would be drawn; Draw fixes it. The sample is drawn in
   the list's random order and does not change afterwards; the seed is fixed with it.
   Drawing another replaces it and keeps the old one in the project. The foot of the
   records list then counts the answered records of the sample and the ones passed over
   (without a category, before the last answer), and the list filters to the sample, its
   records without a category, or those passed over. The Sample window gives the median
   time from opening a record to its first answer and what the rest takes at that pace. If
   the study compares the values of the stratum column, hide it in Settings first.
4. For each record:
   - **C** captures the map on the left. `G` opens Google Maps (satellite) at the
     coordinates, `P` drops a pin there, `V` opens Street View.

     The capture takes the left slot, with a strip giving the record's name, layer, feature
     id and attributes, its coordinates and the time of capture, the basemap, zoom and
     imagery date, the legend and a scale bar.
   - **R** hides the window so you can select a region of the screen (the browser with
     Google Maps); the selection becomes the screenshot of the active slot. `⌘V` pastes an
     image copied with `⌃⇧⌘4`; an image file can also be dropped on a slot. Click a slot to
     make it the active one.
   - **The map** draws every layer of the open register (the point layers whose
     identifier column has the same name: `schools_cnefe` and `health_cnefe` share
     `cnefe_id`), each in the color TERRA gives it in the same file. Hovering a point
     names it and its layer; pressing it opens that record, switching layer if needed; a
     right-click copies "lat, lon" of the place under the pointer, ready to paste into
     Google Maps. The open record is the larger dot under the yellow crosshair, and a
     record with an answer has a white ring. A thin bar at the top of the map shows while
     imagery or layers are loading. The column of buttons at the map's right edge zooms,
     chooses the basemap, shows place names, and adds other layers of the GeoPackage;
     OpenStreetMap layers are not drawn by default, since their points would tell the
     annotator what a hidden `matched` column holds. On Esri World Imagery the legend gives
     the date, sensor, resolution and provider of the imagery at the open record for the
     zoom in view (at Humaitá: 2025-04-14, WorldView-3, 0.31 m, Vantor), and a map capture
     carries them in its strip and in the project.
   - **Paste a location** into the field over the map, or press `⌘V` anywhere outside a
     text field (`L` focuses the field). It reads `-7.546178, -63.067186` as Google Maps
     copies it, decimal commas (`-7,546178; -63,067186`), degrees, minutes and seconds
     (`7°32'46.2"S 63°04'01.9"W`) and Google Maps links. When a record of the register
     lies within 1 m, as when the coordinate was copied from TERRA or QGIS, that record
     opens. Anywhere else the map flies there, marks the place with a blue diamond, and a
     note gives the nearest record and the distance from the open one; the mark goes away
     with the next record. A pair given longitude first is turned round when only that
     order falls within the layer. A map capture with the diamond in view shows it, and
     its legend gives the distance from the record.
   - **1** to **9** choose the category; type what Google Maps shows at the point, the date
     of its imagery (Street View gives it as "Image capture"; when the reference shows none,
     tick "The reference shows no date"), and any notes. `14/03/2023` is read as
     `2023-03-14`.
   - **⌘↵** saves and moves to the next record; **⌥↓ / ⌥↑** move without leaving the form
     (unsaved changes are saved first). **F** shows both screenshots full size; **M**
     switches the left slot between the live map and its screenshot.

The first time a region is captured, macOS asks for Screen Recording permission for the
application (System Settings, Privacy & Security, Screen Recording). Without it the
capture shows the desktop and no windows.

## Reading records again

How much an answer depends on who gives it, or when, is measured with a **second
reading** (Second reading, in the project's menu). It makes a project of its own in a new folder:
the same GeoPackage, categories, hidden columns and seed, no answers, and as its sample a
number of records drawn at random from those answered here (from the sample's, when the
layer has one). Another person opens it, or the same one some weeks later, and works
through its sample without the first answers in view. On another computer its GeoPackage
may need locating once.

Back in the first project, **Compare** in the same window asks for the second reading's
folder, reads it without changing it, and writes into a new folder of `exports/`
`agreement_<layer>.csv` (each record with both first answers and both current ones),
`agreement_matrix_<layer>.csv` (the confusion table, first reading by second) and
`agreement.html`: the share of records with the same first answer and its 95 % Wilson
interval, each category's specific agreement, the table, and the list of disagreements.
First answers are compared because they are the ones given without the other reading in
view. Kappa is not computed; the confusion table holds what any coefficient needs.

## Video frames

A second kind of project annotates **frames taken from public videos** of the road
(BR-230 blockages and daily road conditions), one frame at a time. Choose **Video frames**
under New project and press **Choose folder…** beside TERRA-unicef folder: the three
files it needs, each only read and pinned by its SHA-256, and the export folder are filled
in from it. Each can still be chosen by hand:

![TERRA Ground Truth's image workspace: a road frame with segmented vehicles, annotation tools on the left, and frame and climate details on the right](docs/img/image-workspace.png)

*The image workspace for drawing and editing vehicle annotations on a frame.*

- the road line, TERRA-unicef's `results/layers/br230_map/path_vertices.csv` (lon, lat and
  the km of each vertex);
- the reserve list, a CSV with `municipality_code` (TERRA-unicef's
  `results/tables/data_use/reserve_<date>.csv`);
- IBGE's municipal boundaries as a zipped shapefile (`Mun_Amazonia_Legal_2024_shp.zip`),
  which must hold every reserved municipality.

One video has many frames, and each frame belongs to a **site**, the same physical place on
the road, so that frames of one site on different days form a sequence. For each frame the
form asks the video (address, platform, publication date as shown, the hash of a saved copy
if there is one), the time in the video, the place, the image, the site, the recording
date and time and how the date is known, the mechanism, surface, water in ruts, rut depth,
vehicles stuck (with optional counts) and passing (for each kind, how many got through at
each grade: normal; slow, no slipping; slipping or swerving but alone; only with help;
cannot tell), the interventions (several can act on
one mud trap, such as towing while people push), what the frame does not show, and
observations: what the video reports around the frame in the annotator's own words (a
fall, how the stretch looks or is described), with no names of people and speech told,
not transcribed. Free text is exported as written and never counted. Every save adds a row to `frame_history`, which takes additions only.
**Save and next frame**, or **New frame from this video** under a saved frame, starts a
frame with the same video, site, recording date and time, and place; the time in the video,
the image and the answers about the road start blank. **New frame** starts blank.
The form in progress is kept in `frame-draft.json` in the project folder as it is typed,
and brought back when the project opens again, so closing the application or installing a
new build loses nothing. It is a scratch file, never exported; a place that points at a
reserved municipality is taken out before it is written.

- **The place comes first.** Its precision is one of exact km (±1 km), stretch between
  two named places, or municipality only; the municipality is always needed. The km is
  stored as the video gives it ("KM 147", counted from Altamira), not converted. Coordinates
  can be pasted only for an exact place: the municipality is then found from the boundaries
  and the road km from the road line. An approximate place is never stored as a point.
  For a stretch, an end named exactly as one open municipality (Uruará, Placas) is added to
  the municipalities it crosses; others are chosen from the list.
- **Reserved municipalities are refused.** A place in one, chosen or found from the
  coordinates, is cleared from the form; the frame, its video and its site are not stored,
  and the municipality is not named. The image can only be chosen or dropped once the place
  has passed; until then the image area says what the place still needs.
  A place whose municipality is unknown is refused too, since the reserve cannot be checked.
- **Only blurred images.** Faces and plates must be blurred before a frame is saved, outside
  the application or with **Blur faces & plates**, where each rectangle dragged over the
  picture is blurred. A saved frame can be re-blurred with the same tool; saving creates a
  new image version and marks the replaced image in `frame_image_history` without
  overwriting or deleting its file. The new blur must be confirmed before saving.
- **Test years.** A frame recorded in 2023–2026 is flagged, after a warning that has to be
  confirmed, unless it is one of the three 2026 videos already seen, or was recorded in
  2024–2025 at road km 2,500–2,700 within 25 km of the road. When the recording date or the
  road km is not known, the frame is flagged.
- **Blind reading.** The page shows no map, no model output and no rain.

**Export** writes a new folder under the export folder chosen for the project (for
TERRA-unicef, `results/reading/video_frames/`, which git ignores): `frames.csv` (site by
site, each site's frames in recording order, with their position and the days since the
previous one), `frame_vehicles.csv` (one row per frame, vehicle group, kind and grade, with the count),
`frame_history.csv`, `sites.csv`, `video_frames.gpkg` (layers `frames` and
`sites`, with a point only where the place is exact) and `export.json` (the SHA-256 of
each file, the schema version, the reference files and the test-year rule). No file holds
the moment of the export, so exporting the same project twice gives the same bytes. Images
are not copied; their paths are relative to the project folder, which should stay out of
git.

## What a project folder holds

```
project/
  annotations.sqlite       the project: settings, answers, history, screenshot index
  annotations.schema-<n>.sqlite   the project as it was before an upgrade from version n
  images/<layer>/<fid>/    source-<time>.png, reference-<time>.png
  images/frames/<video>/   frame-<time>.png, in a project of video frames
  frame-draft.json         the frame form in progress, in a project of video frames
  exports/<date_time>/     one folder per export
```

A project made by an earlier version of the application is upgraded when it is opened,
after a copy of its database is kept beside it. The earlier version can still open that
copy; it refuses the upgraded file.

- **The source file is pinned.** The project records the GeoPackage's path and SHA-256.
  When the file at that path changes or disappears, a banner says so, and the project can
  be pointed at the file again; a file with a different hash is accepted only on request,
  and the old hash is kept.
- **The first answer is kept.** Every save that changes something adds a row to
  `annotation_history`, which triggers make insert-only, and each record keeps
  `first_category`, the first category it was given. A judgement asked again until it
  gives another answer still shows the first one.
- **Screenshots are never overwritten.** A replaced or removed screenshot keeps its file
  and its row, marked with the time it stopped being current.
- **Blind annotation.** In Settings, any column of a layer can be hidden while annotating:
  it is left out of the header, the attribute table, the search and the map picture, so the
  judgement is not made knowing it (the road surface, say, when the study compares paved
  and unpaved stretches). It is still exported.
- **Categories** are the project's own. Six are offered (facility at the point, nearby but
  not at the point, other use, abandoned, nothing built, cannot tell); labels can be edited
  and categories added. A category already used in a saved answer cannot be removed.

## Exports

**Export** writes a new folder under `exports/` and shows it in the Finder:

| File | Contents |
|---|---|
| `annotations_<layer>.csv` | one row per record with an answer or a screenshot: category and its label, first category, number of revisions, reference label, the date of the reference imagery and whether it was recorded, not shown or not recorded, the date and source of the Esri imagery in the map capture, notes, annotator, times, screenshot paths and SHA-256, the source file and its SHA-256, and every source attribute as `gpkg_<column>` |
| `history_<layer>.csv` | every saved revision, in order, with the moment the record was opened before it |
| `annotations.gpkg` | one point layer per annotated layer, `<layer>_annotations`, with the answer and the source attributes, for QGIS |
| `samples.csv`, `sample_strata.csv` | each sample's design (population, strata, allocation, seed, when it was drawn and replaced, answers that existed before it), and each stratum's size and the number drawn |
| `sample_<id>.csv` | the records of a sample in their order, with their stratum and status: answered, passed over, or not reached |
| `estimates_<layer>.csv` | the share of each category, with its 95 % interval and the method, for the population and each stratum of the layer's sample; without a sample, the shares of the answered records with no interval |
| `report.html` | the same shares as tables, with what the sample left unanswered and the median time per record; then each record with its two screenshots side by side, grouped by category |

## Network

The application sends requests only for basemap tiles, to Esri (World Imagery, World
Street Map, place names) and EOX (Sentinel-2 cloudless 2025), and, on World Imagery, for
the date of the imagery at the open record, to the Citations layer of the same Esri
service. A tile request carries the area in view; a date request carries the record's
coordinates. Google Maps is opened in the browser and never loaded inside the
application: Google's terms do not allow its tiles in another application's map, and the
browser shows its latest imagery and place labels anyway.

Where Esri has no imagery at a zoom it serves a gray "Map data not yet available" tile. In
the interior of Brazil its finest level often stops at 17 (measured at Humaitá, AM). The
map asks for missing tiles as errors instead and shows the finest level that exists,
enlarged.

## When something goes wrong

The page writes what fails (map and tile errors, a map that stays loading for more than
20 s, uncaught errors) to `~/Library/Logs/TERRA-Ground-Truth/page.log`, which Console.app also
lists. Send that file with a description of what was on screen.

## Limits

- Layers in a geographic system (EPSG:4326, SIRGAS 2000 EPSG:4674) or in Web Mercator are
  read. A layer in a projected system such as UTM is listed with the reason it cannot be
  read; save a copy in EPSG:4326 (`ogr2ogr -t_srs EPSG:4326`).
- Region capture and clipboard paste use macOS tools. On other systems a screenshot reaches
  a slot as a dropped or chosen file.
- One annotator per project at a time: the project is a single SQLite file.
- An account is local to the computer. A project folder taken to another computer keeps
  each save's account id and annotator's name, but the id names no account there.
- Exports do not carry the account's id yet; the annotator's name is exported as before.

## Repository layout

| Path | What it is |
|---|---|
| `*.go` at the root | the Wails application; `app_<subject>.go` holds the methods bound to the frontend |
| `internal/gpkg` | reads GeoPackages (GP header and WKB) and writes the exported one |
| `internal/annotation` | the project folder: settings, answers, history, screenshots |
| `internal/exports` | CSV, GeoPackage and HTML exports |
| `internal/videoframe` | the rules of a video frame: closed lists, places, the reserve check, the test years |
| `internal/municipality` | IBGE municipal boundaries (zipped shapefile) and the reserve list |
| `internal/road` | the road km of a position, along TERRA-unicef's road line |
| `frontend/src/lib` | logic without React (list order, coordinates, formats, Google Maps links, the map picture, the frame form), tested with Vitest |
| `frontend/src/components`, `pages` | the interface |
| `frontend/wailsjs` | bindings generated by `wails build` and `wails dev` from the bound Go methods |

## Checks

From the root:

```sh
gofmt -l .                # prints nothing
go vet ./...
go test -race ./...
```

From `frontend/`:

```sh
npm run check:format
npx tsc --noEmit
npm test
```

## Documentation

- [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md): how the application reads the GeoPackage,
  keeps a project, draws and captures the map, and why each of those choices was made.
- [AGENTS.md](AGENTS.md): the rules for coding agents working in this repository.

## License

GNU General Public License, version 3. See [LICENSE](LICENSE).
