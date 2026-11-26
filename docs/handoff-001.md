# Handoff: annotating video frames in TERRA-annotation

From the TERRA-unicef session (2026-11-26). Today the tool is used to check point records against
satellite images. The researcher wants the same tool to annotate frames (screenshots) taken from
public videos of the BR-230 that show road blockages and daily road conditions.

## What exists now (read from `TERRA-unicef/TERRA-annotation/annotations.sqlite`, schema_version 4)

- Tables: `project`, `annotation`, `annotation_history`, `image`, `sample`, `sample_record`.
- `annotation_history` takes additions only: triggers abort UPDATE and DELETE. `sample` and
  `sample_record` cannot be changed after a draw. Every `image` row stores the path, sha256, size,
  origin, imagery date and imagery source.
- The current layer is a GeoPackage of schools and health facilities
  (`results/layers/br230_map/br230_schools_health.gpkg`). Answers are categories per point
  ("present", "displaced", ...).

Keep the satellite workflow working as it is. Video frames are a new kind of record, not a new
category of the old one. Bump the schema to 5, with a migration that leaves every existing row
unchanged.

## What a video-frame record holds

One **video** has many **frames**. A frame belongs to a **site**, the same physical place on the road,
so that frames of the same mud trap on different days form a sequence. That sequence is the
main reason for the feature: the project needs to see how a mud trap changes from one day to the
next, with and without rain.

**Video:** URL, platform, publication date as shown, sha256 of the page or file if it is
saved. No uploader name, no names of people, no transcribed speech.

**Frame:** the video, the time offset in the video, the image path and sha256, and a flag set when faces and plates are
blurred. A frame cannot be saved before that flag is set. Store only the blurred image.

**Answers per frame.** Use closed lists, plus one free-text note:

| Field | Options |
|---|---|
| Recording date and time | date, time or "unknown" |
| How the date is known | stated in the video; title; description; publication date only; unknown |
| Place | km on the BR-230 and/or lon/lat, always with a precision class: exact km (±1 km); stretch between two named places; municipality only; unknown. Approximate places are allowed and drawn with their precision; never show them as exact points |
| Same site as | link to an existing site, or a new site |
| Mechanism | mud (wheels sink); slippery surface (wheels slip, no sinking); dust or loose layer; water over the road; bridge or culvert; crater; other; cannot tell |
| Surface | dry; wet; raining now; cannot tell |
| Water standing in ruts | yes; no; cannot tell |
| Rut depth, compared with the wheel | none; up to a quarter of the wheel; a quarter to half; above half; cannot tell |
| Vehicles stuck (several allowed, optional count) | motorcycle; car; 4x4 pickup; 4x2 pickup; bus; school bus; empty truck; loaded truck; tractor; cannot tell |
| Vehicles passing | same list |
| Intervention | none; towed by a vehicle; towed by a tractor; machine grading; gravel added; people pushing; cannot tell |
| Not visible | free text (for example "does not show the whole road width") |

Every save adds a row to the history, as the current annotation does.

## Rules of the project the tool must enforce

1. **Reserve.** No frame from the 517 reserved municipalities. The list is in
   `TERRA-unicef/results/tables/data_use/reserve_2026_11_18.csv`, by municipality code and by state
   and name. When a place falls in a reserved municipality, the tool refuses it. It does not store
   or show the frame, and it does not show the municipality name. The places the researcher
   works on now (Medicilândia and Uruará, PA) are open.
2. **Test years.** Recording dates from 2023 to 2026 belong to the held-out test years. Two
   exceptions are already out of the test: the weeks of 2024–2025 between road km 2,500 and 2,700,
   and three 2026 videos already seen. The tool warns before a frame from the test years is
   saved, and stores a flag on it. Whether to go on is the researcher's call.
3. **Blind reading.** The video form shows no model output: no mud-trap map, no rain, no
   soft-road layer. The annotator records what the image shows, before anyone compares it with a
   model.
4. **People.** Faces and plates are blurred, and no names are recorded.
5. **What the records are for.** A video frame records a moment someone chose to film. It is not a
   measurement of the road, and a day without a video is unknown, not a clear day. The tool
   collects and exports; it never scores a model.

## Export

- A CSV file and a GeoPackage layer of sites and frames. Each place carries its precision class,
  and lon/lat stays empty when the place is not exact.
- A sidecar file with the sha256 of the export and the schema version.
- Exported to a folder the TERRA-unicef session reads from, outside git:
  `TERRA-unicef/results/reading/video_frames/`. Images stay out of git.

## Acceptance tests

- `annotation_history` and the new history table still refuse UPDATE and DELETE.
- A frame without the blur flag cannot be saved.
- A place in a reserved municipality is refused, and nothing about it is stored.
- A frame dated 2023–2026 outside the listed exceptions shows the warning and stores the flag.
- Two frames linked to the same site, on different days, come out as one sequence in the export.
- Exporting the same database twice gives byte-identical files.
- The existing satellite projects open and save as before.

## Out of scope

Automatic detection in frames, downloading videos, and any comparison with the mud model.

Code and documentation in English. Chat with the researcher in Portuguese.
