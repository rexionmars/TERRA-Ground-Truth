package exports

import (
	"crypto/sha256"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"os"
	"path/filepath"
	"slices"
	"sort"
	"strconv"
	"strings"
	"time"

	"terra-ground-truth/internal/annotation"
	"terra-ground-truth/internal/climate"
	"terra-ground-truth/internal/gpkg"
	"terra-ground-truth/internal/videoframe"
)

// VideoResult lists what an export of video frames wrote.
type VideoResult struct {
	Dir    string   `json:"dir"`
	Files  []string `json:"files"`
	Frames int      `json:"frames"`
	Sites  int      `json:"sites"`
}

// The files of an export of video frames.
const (
	FramesCSV       = "frames.csv"
	FrameHistoryCSV = "frame_history.csv"
	FrameClimateCSV = "frame_climate.csv"
	SitesCSV        = "sites.csv"
	// FrameVehiclesCSV has one row per frame, vehicle group, kind and grade:
	// the long form of the vehicle answers, which a count per grade needs.
	FrameVehiclesCSV = "frame_vehicles.csv"
	FramesGPKG       = "video_frames.gpkg"
	ExportSidecar    = "export.json"
)

// orderedFrame is a frame in its site's sequence.
type orderedFrame struct {
	annotation.Frame
	video    annotation.VideoRow
	position int
	// gap is the number of days since the frame before it in the site,
	// when both dates are known.
	gap *int
}

// laterDate orders known dates first and unknown ones after them.
func dateKey(d string) string {
	if d == videoframe.Unknown {
		return "~"
	}
	return d
}

/*
sequence orders the frames site by site and, inside a site, by recording
date and time (unknown last), then video and offset. Frames of one site on
different days are one sequence: the order in which the site changed.
*/
func sequence(frames []annotation.Frame, videos map[int64]annotation.VideoRow) []orderedFrame {
	out := make([]orderedFrame, len(frames))
	for i, f := range frames {
		out[i] = orderedFrame{Frame: f, video: videos[f.VideoID]}
	}
	sort.SliceStable(out, func(i, j int) bool {
		a, b := out[i], out[j]
		if a.SiteID != b.SiteID {
			return a.SiteID < b.SiteID
		}
		if x, y := dateKey(a.Answer.RecordedDate), dateKey(b.Answer.RecordedDate); x != y {
			return x < y
		}
		if x, y := dateKey(a.Answer.RecordedTime), dateKey(b.Answer.RecordedTime); x != y {
			return x < y
		}
		if a.VideoID != b.VideoID {
			return a.VideoID < b.VideoID
		}
		if a.OffsetS != b.OffsetS {
			return a.OffsetS < b.OffsetS
		}
		return a.ID < b.ID
	})
	for i := range out {
		if i > 0 && out[i-1].SiteID == out[i].SiteID {
			out[i].position = out[i-1].position + 1
			prev, err1 := time.Parse("2006-01-02", out[i-1].Answer.RecordedDate)
			cur, err2 := time.Parse("2006-01-02", out[i].Answer.RecordedDate)
			if err1 == nil && err2 == nil {
				g := int(cur.Sub(prev).Hours() / 24)
				out[i].gap = &g
			}
		} else {
			out[i].position = 1
		}
	}
	return out
}

func optionalInt(v *int) string {
	if v == nil {
		return ""
	}
	return strconv.Itoa(*v)
}

func fixed(v *float64, decimals int) string {
	if v == nil {
		return ""
	}
	return strconv.FormatFloat(*v, 'f', decimals, 64)
}

func knownOrEmpty(v string) string {
	if v == videoframe.Unknown {
		return ""
	}
	return v
}

func yesNo(b bool) string {
	if b {
		return "1"
	}
	return "0"
}

// position is the place's coordinates, only for an exact place.
func position(p videoframe.Place) (lon, lat *float64) {
	if p.Precision == videoframe.PrecisionExactKm && p.Lon != nil && p.Lat != nil {
		return p.Lon, p.Lat
	}
	return nil, nil
}

func municipalityCells(st annotation.FrameState) (codes, names, states string) {
	var c, n, s []string
	for _, m := range st.Found {
		c, n, s = append(c, m.Code), append(n, m.Name), append(s, m.State)
	}
	return strings.Join(c, "; "), strings.Join(n, "; "), strings.Join(s, "; ")
}

// vehicleColumns are, for each kind of the list, whether it was marked
// and, except for "cannot tell", how many were counted.
func vehicleColumns(prefix string, counts bool) []string {
	var out []string
	for _, v := range videoframe.Vehicles {
		out = append(out, prefix+"_"+v.ID)
		if counts && v.ID != videoframe.CannotTell {
			out = append(out, prefix+"_"+v.ID+"_count")
		}
	}
	return out
}

// vehicleCells are whether each kind was marked and, with counts, how many.
// Vehicles passing are counted grade by grade in frame_vehicles.csv instead.
func vehicleCells(list []videoframe.VehicleCount, counts bool) []string {
	var out []string
	for _, v := range videoframe.Vehicles {
		var found *videoframe.VehicleCount
		for i := range list {
			if list[i].Kind == v.ID {
				found = &list[i]
			}
		}
		out = append(out, yesNo(found != nil))
		if counts && v.ID != videoframe.CannotTell {
			if found != nil {
				out = append(out, optionalInt(found.Count))
			} else {
				out = append(out, "")
			}
		}
	}
	return out
}

var vehicleHead = []string{"frame_id", "site_id", "site_position", "recorded_date", "group", "kind",
	"difficulty", "count"}

// vehicleRows are a frame's vehicles, stuck then passing, in the order of the
// lists: one row per kind stuck, and one per grade of a kind passing. The
// count is empty when it was not counted.
func vehicleRows(f orderedFrame) [][]string {
	head := []string{strconv.FormatInt(f.ID, 10), strconv.FormatInt(f.SiteID, 10), strconv.Itoa(f.position),
		knownOrEmpty(f.Answer.RecordedDate)}
	row := func(group, kind, grade string, count *int) []string {
		return append(append([]string{}, head...), group, kind, grade, optionalInt(count))
	}
	var out [][]string
	for _, v := range f.Answer.VehiclesStuck {
		out = append(out, row("stuck", v.Kind, "", v.Count))
	}
	for _, v := range f.Answer.VehiclesPassing {
		if len(v.Difficulty) == 0 {
			out = append(out, row("passing", v.Kind, "", v.Count))
		}
		for _, g := range v.Difficulty {
			out = append(out, row("passing", v.Kind, g.Grade, g.Count))
		}
	}
	return out
}

// answerColumns and answerCells are the columns a frame and a revision
// share: the answer, its place and its test-period flag.
func answerColumns() []string {
	cols := []string{"recorded_date", "recorded_date_known", "recorded_time", "date_source",
		"place_precision", "km_stated", "km_reference", "stretch_from", "stretch_to", "lon", "lat",
		"municipality_codes", "municipality_names", "states", "outside_boundaries", "road_km", "road_distance_km",
		"mechanism", "surface", "standing_water", "rut_depth"}
	cols = append(cols, vehicleColumns("stuck", true)...)
	cols = append(cols, vehicleColumns("passing", false)...)
	for _, o := range videoframe.Interventions {
		cols = append(cols, "intervention_"+o.ID)
	}
	return append(cols, "not_visible", "observations", "test_period", "test_period_reason",
		"test_period_accepted_at", "annotations_json")
}

func annotationJSON(set *videoframe.AnnotationSet) (string, error) {
	if set == nil {
		return "", nil
	}
	data, err := json.Marshal(set)
	if err != nil {
		return "", fmt.Errorf("encode frame annotations: %w", err)
	}
	return string(data), nil
}

func answerCells(st annotation.FrameState) ([]string, error) {
	a := st.Answer
	lon, lat := position(a.Place)
	codes, names, states := municipalityCells(st)
	accepted := ""
	if st.TestPeriodAcceptedAt != nil {
		accepted = *st.TestPeriodAcceptedAt
	}
	annotations, err := annotationJSON(a.Annotations)
	if err != nil {
		return nil, err
	}
	cells := []string{knownOrEmpty(a.RecordedDate), yesNo(a.RecordedDate != videoframe.Unknown),
		knownOrEmpty(a.RecordedTime), a.DateSource,
		a.Place.Precision, floatCell(a.Place.Km), a.Place.KmReference, a.Place.StretchFrom, a.Place.StretchTo,
		floatCell(lon), floatCell(lat), codes, names, states, yesNo(st.OutsideBoundaries),
		fixed(st.RoadKm, 3), fixed(st.RoadDistanceKm, 3),
		a.Mechanism, a.Surface, a.StandingWater, a.RutDepth}
	cells = append(cells, vehicleCells(a.VehiclesStuck, true)...)
	cells = append(cells, vehicleCells(a.VehiclesPassing, false)...)
	for _, o := range videoframe.Interventions {
		cells = append(cells, yesNo(slices.Contains(a.Interventions, o.ID)))
	}
	return append(cells, a.NotVisible, a.Observations, yesNo(st.TestPeriod.InTest), st.TestPeriod.Reason,
		accepted, annotations), nil
}

var frameHead = []string{"frame_id", "site_id", "site_label", "site_position", "days_since_previous_in_site",
	"video_id", "video_url", "video_key", "platform", "published_as_shown", "published_date", "offset_s"}

var frameTail = []string{"blurred", "image_path", "image_sha256", "image_bytes", "annotator", "created_at",
	"updated_at", "revision"}

func frameRow(f orderedFrame) ([]string, error) {
	gap := ""
	if f.gap != nil {
		gap = strconv.Itoa(*f.gap)
	}
	row := []string{strconv.FormatInt(f.ID, 10), strconv.FormatInt(f.SiteID, 10), f.SiteLabel,
		strconv.Itoa(f.position), gap, strconv.FormatInt(f.VideoID, 10), f.video.URL, f.video.Key,
		f.video.Platform, f.video.PublishedAsShown, knownOrEmpty(f.video.PublishedDate), strconv.FormatInt(f.OffsetS, 10)}
	answer, err := answerCells(f.FrameState)
	if err != nil {
		return nil, err
	}
	row = append(row, answer...)
	return append(row, yesNo(f.Blurred), f.Image.Path, f.Image.SHA256, strconv.FormatInt(f.Image.Bytes, 10),
		f.Annotator, f.CreatedAt, f.UpdatedAt, strconv.Itoa(f.Revision)), nil
}

// precisionRank orders the classes from the finest.
var precisionRank = map[string]int{
	videoframe.PrecisionExactKm: 0, videoframe.PrecisionStretch: 1, videoframe.PrecisionMunicipality: 2,
}

type siteRow struct {
	annotation.Site
	first, last string
	precision   string
	lon, lat    *float64
}

// sites summarises each site from its frames in sequence order: the dates
// they span, the finest precision among them and the position of the first
// exact one.
func sites(list []annotation.Site, frames []orderedFrame) []siteRow {
	out := make([]siteRow, 0, len(list))
	for _, s := range list {
		r := siteRow{Site: s}
		for _, f := range frames {
			if f.SiteID != s.ID {
				continue
			}
			if d := f.Answer.RecordedDate; d != videoframe.Unknown {
				if r.first == "" || d < r.first {
					r.first = d
				}
				if d > r.last {
					r.last = d
				}
			}
			p := f.Answer.Place.Precision
			if r.precision == "" || precisionRank[p] < precisionRank[r.precision] {
				r.precision = p
			}
			if lon, lat := position(f.Answer.Place); lon != nil && r.lon == nil {
				r.lon, r.lat = lon, lat
			}
		}
		if r.Frames > 0 {
			out = append(out, r)
		}
	}
	return out
}

var siteHead = []string{"site_id", "site_label", "frames", "first_recorded_date", "last_recorded_date",
	"days_spanned", "finest_precision", "lon", "lat", "created_at"}

func (r siteRow) cells() []string {
	span := ""
	if a, err1 := time.Parse("2006-01-02", r.first); err1 == nil {
		if b, err2 := time.Parse("2006-01-02", r.last); err2 == nil {
			span = strconv.Itoa(int(b.Sub(a).Hours() / 24))
		}
	}
	return []string{strconv.FormatInt(r.ID, 10), r.Label, strconv.Itoa(r.Frames), r.first, r.last, span,
		r.precision, floatCell(r.lon), floatCell(r.lat), r.CreatedAt}
}

/*
WriteVideoFrames exports a video-frame project into a new folder under
parent: frames.csv (one row per frame, site by site in sequence order),
frame_history.csv (every revision), sites.csv, video_frames.gpkg (layers
frames and sites, with a point only where the place is exact) and
export.json (the SHA-256 of each file, the schema version, the reference
files and the test-period rule). No file holds the moment of the export, so
the same project exported twice gives the same bytes. Images are not copied:
their paths are relative to the project folder.
*/
func WriteVideoFrames(p *annotation.Project, parent string) (*VideoResult, error) {
	info, err := p.Info()
	if err != nil {
		return nil, err
	}
	if info.Kind != annotation.KindVideoFrames {
		return nil, errors.New("the project is not a project of video frames")
	}
	frames, err := p.Frames()
	if err != nil {
		return nil, err
	}
	if len(frames) == 0 {
		return nil, errors.New("the project has no frames to export yet")
	}
	vlist, err := p.Videos()
	if err != nil {
		return nil, err
	}
	videos := map[int64]annotation.VideoRow{}
	for _, v := range vlist {
		videos[v.ID] = v
	}
	slist, err := p.Sites()
	if err != nil {
		return nil, err
	}
	history, err := p.FrameHistory(0)
	if err != nil {
		return nil, err
	}
	ordered := sequence(frames, videos)
	siteRows := sites(slist, ordered)

	dir, err := newExportDir(parent, "")
	if err != nil {
		return nil, err
	}
	res := &VideoResult{Dir: dir, Frames: len(frames), Sites: len(siteRows)}

	header := append(append(append([]string{}, frameHead...), answerColumns()...), frameTail...)
	var rows [][]string
	for _, f := range ordered {
		row, err := frameRow(f)
		if err != nil {
			return nil, fmt.Errorf("export frame %d: %w", f.ID, err)
		}
		rows = append(rows, row)
	}
	if err := writeCSV(filepath.Join(dir, FramesCSV), header, rows); err != nil {
		return nil, err
	}
	hHeader := append(append([]string{"history_id", "frame_id", "revision", "site_id"}, answerColumns()...),
		"annotator", "saved_at", "opened_at")
	rows = nil
	for _, h := range history {
		opened := ""
		if h.OpenedAt != nil {
			opened = *h.OpenedAt
		}
		row := []string{strconv.FormatInt(h.ID, 10), strconv.FormatInt(h.FrameID, 10), strconv.Itoa(h.Revision),
			strconv.FormatInt(h.SiteID, 10)}
		answer, err := answerCells(h.FrameState)
		if err != nil {
			return nil, fmt.Errorf("export frame history %d: %w", h.ID, err)
		}
		row = append(row, answer...)
		rows = append(rows, append(row, h.Annotator, h.SavedAt, opened))
	}
	if err := writeCSV(filepath.Join(dir, FrameHistoryCSV), hHeader, rows); err != nil {
		return nil, err
	}
	climateRows, err := frameClimateRows(p)
	if err != nil {
		return nil, err
	}
	climateHead := []string{
		"observation_id", "frame_id", "frame_revision", "retrieved_at",
		"recorded_date", "recorded_time", "date_source", "latitude", "longitude",
		"point_source", "km_stated", "km_reference", "km_zero", "point_uncertainty_km",
		"timezone", "status", "observation_reason", "dataset", "dataset_version",
		"provider", "spatial_temporal_resolution", "attribution", "license",
		"source_status", "source_reason", "metric_key", "metric", "value", "unit",
		"period", "metric_source", "metric_reason",
	}
	if err := writeCSV(filepath.Join(dir, FrameClimateCSV), climateHead, climateRows); err != nil {
		return nil, err
	}
	rows = nil
	for _, s := range siteRows {
		rows = append(rows, s.cells())
	}
	if err := writeCSV(filepath.Join(dir, SitesCSV), siteHead, rows); err != nil {
		return nil, err
	}
	if err := writeFramesGeoPackage(filepath.Join(dir, FramesGPKG), header, ordered, siteRows); err != nil {
		return nil, err
	}
	rows = nil
	for _, f := range ordered {
		rows = append(rows, vehicleRows(f)...)
	}
	if err := writeCSV(filepath.Join(dir, FrameVehiclesCSV), vehicleHead, rows); err != nil {
		return nil, err
	}
	files := []string{FramesCSV, FrameVehiclesCSV, FrameHistoryCSV, FrameClimateCSV, SitesCSV, FramesGPKG}
	if err := writeSidecar(dir, files, info); err != nil {
		return nil, err
	}
	res.Files = append(files, ExportSidecar)
	return res, nil
}

func frameClimateRows(p *annotation.Project) ([][]string, error) {
	observations, err := p.FrameClimateObservations()
	if err != nil {
		return nil, err
	}
	rows := [][]string{}
	for _, observation := range observations {
		snapshot := observation.Snapshot
		if len(snapshot.Measurements) == 0 {
			rows = append(rows, climateRow(observation, climate.Measurement{}, nil))
			continue
		}
		for _, measurement := range snapshot.Measurements {
			var source *climate.Source
			for i := range snapshot.Sources {
				if snapshot.Sources[i].Dataset == measurement.Source {
					source = &snapshot.Sources[i]
					break
				}
			}
			rows = append(rows, climateRow(observation, measurement, source))
		}
	}
	return rows, nil
}

func climateRow(observation annotation.FrameClimateObservation, measurement climate.Measurement, source *climate.Source) []string {
	snapshot := observation.Snapshot
	sourceCells := []string{"", "", "", "", "", "", ""}
	if source != nil {
		sourceCells = []string{
			source.Dataset, source.Version, source.Provider, source.Resolution,
			source.Attribution, source.License, source.Status,
		}
	}
	sourceReason := ""
	if source != nil {
		sourceReason = source.Reason
	}
	return []string{
		strconv.FormatInt(observation.ID, 10),
		strconv.FormatInt(observation.FrameID, 10),
		strconv.Itoa(observation.Revision),
		snapshot.RetrievedAt,
		snapshot.RecordedDate,
		snapshot.RecordedTime,
		snapshot.DateSource,
		fixed(snapshot.Latitude, 6),
		fixed(snapshot.Longitude, 6),
		snapshot.PointSource,
		fixed(snapshot.KmStated, 1),
		snapshot.KmReference,
		fixed(snapshot.KmZero, 1),
		fixed(snapshot.PointUncertaintyKm, 1),
		snapshot.Timezone,
		snapshot.Status,
		snapshot.Reason,
		sourceCells[0],
		sourceCells[1],
		sourceCells[2],
		sourceCells[3],
		sourceCells[4],
		sourceCells[5],
		sourceCells[6],
		sourceReason,
		measurement.Key,
		measurement.Label,
		fixed(measurement.Value, 3),
		measurement.Unit,
		measurement.Period,
		measurement.Source,
		measurement.Reason,
	}
}

/*
writeFramesGeoPackage writes the frames and sites layers with every column
as TEXT, as the CSV has them, so an empty cell stays empty rather than 0.
Its last_change is the latest save of a frame, not the moment of writing.
*/
func writeFramesGeoPackage(path string, header []string, frames []orderedFrame, siteRows []siteRow) error {
	w, err := gpkg.Create(path)
	if err != nil {
		return err
	}
	latest := ""
	for _, f := range frames {
		if f.UpdatedAt > latest {
			latest = f.UpdatedAt
		}
	}
	if t, err := time.Parse(time.RFC3339, latest); err == nil {
		w.LastChange = t.UTC().Format("2006-01-02T15:04:05.000Z")
	}
	text := func(names []string) []gpkg.Column {
		cols := make([]gpkg.Column, len(names))
		for i, n := range names {
			cols[i] = gpkg.Column{Name: n, Type: "TEXT"}
		}
		return cols
	}
	values := func(cells []string) []any {
		out := make([]any, len(cells))
		for i, c := range cells {
			out[i] = c
		}
		return out
	}
	point := func(lon, lat *float64, cells []string) gpkg.PointRow {
		if lon == nil {
			return gpkg.PointRow{NoGeometry: true, Values: values(cells)}
		}
		return gpkg.PointRow{Lon: *lon, Lat: *lat, Values: values(cells)}
	}
	var fr, sr []gpkg.PointRow
	for _, f := range frames {
		row, err := frameRow(f)
		if err != nil {
			_ = w.Close()
			return fmt.Errorf("export frame %d: %w", f.ID, err)
		}
		lon, lat := position(f.Answer.Place)
		fr = append(fr, point(lon, lat, row))
	}
	for _, s := range siteRows {
		sr = append(sr, point(s.lon, s.lat, s.cells()))
	}
	if err := w.AddPointLayer("frames", "video frames, one per row; a point only where the place is exact", text(header), fr); err != nil {
		_ = w.Close()
		return err
	}
	if err := w.AddPointLayer("sites", "sites of the video frames; a point only where a frame of the site has an exact place", text(siteHead), sr); err != nil {
		_ = w.Close()
		return err
	}
	return w.Close()
}

type sidecarFile struct {
	Name   string `json:"name"`
	SHA256 string `json:"sha256"`
	Bytes  int64  `json:"bytes"`
}

type sidecarReference struct {
	File   string `json:"file"`
	SHA256 string `json:"sha256"`
	Bytes  int64  `json:"bytes"`
}

type sidecar struct {
	Project       string                      `json:"project"`
	ProjectDir    string                      `json:"project_dir"`
	Kind          string                      `json:"kind"`
	SchemaVersion int                         `json:"schema_version"`
	Files         []sidecarFile               `json:"files"`
	References    map[string]sidecarReference `json:"references"`
	TestPeriod    videoframe.TestRules        `json:"test_period_rule"`
	Notes         []string                    `json:"notes"`
}

func hashFile(path string) (sidecarFile, error) {
	f, err := os.Open(path)
	if err != nil {
		return sidecarFile{}, fmt.Errorf("hash %s: %w", filepath.Base(path), err)
	}
	defer func() { _ = f.Close() }()
	h := sha256.New()
	n, err := io.Copy(h, f)
	if err != nil {
		return sidecarFile{}, fmt.Errorf("hash %s: %w", filepath.Base(path), err)
	}
	return sidecarFile{Name: filepath.Base(path), SHA256: hex.EncodeToString(h.Sum(nil)), Bytes: n}, nil
}

func writeSidecar(dir string, files []string, info annotation.Info) error {
	s := sidecar{
		Project: info.Name, ProjectDir: info.Dir, Kind: info.Kind, SchemaVersion: annotation.SchemaVersion(),
		References: map[string]sidecarReference{}, TestPeriod: videoframe.Rules(),
		Notes: []string{
			"A video frame records a moment someone chose to film. It is not a measurement of the road, and a day without a video is unknown, not a clear day.",
			"lon and lat are given only for a place of precision exact_km; road_km is the km along TERRA-unicef's path_vertices.csv, computed from lon and lat.",
			"climate latitude and longitude are the point the frame's place resolved to; point_source says whether they are the place's own coordinates or a km counted from Altamira, and km_zero is the road km of local km 0 used for that conversion.",
			"km_stated is the km the video gives, in the reference km_reference names, not a road km.",
			"Images are not copied: image_path is relative to project_dir, and image_sha256 identifies the file.",
			"annotations_json is the versioned segmentation of each current frame or saved revision, in image pixels.",
		},
	}
	for _, name := range files {
		f, err := hashFile(filepath.Join(dir, name))
		if err != nil {
			return err
		}
		s.Files = append(s.Files, f)
	}
	if v := info.Video; v != nil {
		for name, r := range map[string]annotation.Reference{
			annotation.ReferenceRoad: v.Road, annotation.ReferenceReserve: v.Reserve, annotation.ReferenceBoundaries: v.Boundaries,
		} {
			s.References[name] = sidecarReference{File: filepath.Base(r.Path), SHA256: r.SHA256, Bytes: r.Bytes}
		}
	}
	b, err := json.MarshalIndent(s, "", "  ")
	if err != nil {
		return fmt.Errorf("write %s: %w", ExportSidecar, err)
	}
	if err := os.WriteFile(filepath.Join(dir, ExportSidecar), append(b, '\n'), 0o644); err != nil {
		return fmt.Errorf("write %s: %w", ExportSidecar, err)
	}
	return nil
}
