package exports

import (
	"bytes"
	"encoding/csv"
	"encoding/json"
	"image"
	"image/png"
	"os"
	"path/filepath"
	"strconv"
	"strings"
	"testing"

	"terra-ground-truth/internal/annotation"
	"terra-ground-truth/internal/climate"
	"terra-ground-truth/internal/gpkg"
	"terra-ground-truth/internal/municipality"
	"terra-ground-truth/internal/road"
	"terra-ground-truth/internal/videoframe"
)

func ptr[T any](v T) *T { return &v }

/*
videoProject makes a video-frame project with one open municipality around
a road at 3.5° S (km 2500 at 54° W to 2700 at 52° W) and saves three frames:
two of one site on different days, the later one exact, and one of a second
site known only by its municipality.
*/
func videoProject(t *testing.T) *annotation.Project {
	t.Helper()
	dir := t.TempDir()
	line := filepath.Join(dir, "path_vertices.csv")
	reserve := filepath.Join(dir, "reserve.csv")
	zipPath := filepath.Join(dir, "municipalities.zip")
	img := filepath.Join(dir, "frame.png")
	var b bytes.Buffer
	if err := png.Encode(&b, image.NewRGBA(image.Rect(0, 0, 4, 3))); err != nil {
		t.Fatal(err)
	}
	for path, body := range map[string][]byte{
		line:    []byte("lon,lat,km\n-54,-3.5,2500\n-52,-3.5,2700\n"),
		reserve: []byte("municipality_code\n1500003\n"),
		zipPath: []byte("stands in for the boundary file"),
		img:     b.Bytes(),
	} {
		if err := os.WriteFile(path, body, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	var vs annotation.VideoSettings
	for path, dst := range map[string]*annotation.Source{line: &vs.Road, reserve: &vs.Reserve, zipPath: &vs.Boundaries} {
		s, err := annotation.HashFile(path)
		if err != nil {
			t.Fatal(err)
		}
		*dst = s
	}
	p, err := annotation.CreateVideo(filepath.Join(dir, "project"), "frames", "A", vs)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = p.Close() })
	bounds, err := municipality.NewBoundaries([]municipality.Polygon{
		{Municipality: municipality.Municipality{Code: "1500001", Name: "Uruará", State: "PA"},
			Rings: [][]float64{{-55, -4, -55, -3, -51, -3, -51, -4, -55, -4}}},
		{Municipality: municipality.Municipality{Code: "1500003", Name: "Closed Town", State: "PA"},
			Rings: [][]float64{{-51, -4, -51, -3, -50, -3, -50, -4, -51, -4}}},
	})
	if err != nil {
		t.Fatal(err)
	}
	res, err := municipality.ReadReserve(reserve)
	if err != nil {
		t.Fatal(err)
	}
	l, err := road.ReadLine(line)
	if err != nil {
		t.Fatal(err)
	}
	refs := &videoframe.References{Boundaries: bounds, Reserve: res, Road: l}

	answer := func(date string, place videoframe.Place) videoframe.Answer {
		return videoframe.Answer{RecordedDate: date, RecordedTime: videoframe.Unknown, DateSource: "title", Place: place,
			Mechanism: "mud", Surface: "wet", StandingWater: "yes", RutDepth: "above_half",
			VehiclesStuck: []videoframe.VehicleCount{{Kind: "truck_loaded", Count: ptr(3)}},
			VehiclesPassing: []videoframe.VehicleCount{{Kind: "car", Difficulty: []videoframe.GradeCount{
				{Grade: "normal", Count: ptr(2)}, {Grade: "with_help", Count: ptr(1)}}}}, Interventions: []string{"machine_grading", "towed_by_tractor"},
			Observations: "  A motorcycle falls in the ruts; the driver says the stretch has been like this for a week.  "}
	}
	byMunicipality := videoframe.Place{Precision: videoframe.PrecisionMunicipality, Municipalities: []string{"1500001"}}
	exact := videoframe.Place{Precision: videoframe.PrecisionExactKm, Km: ptr(147.0), KmReference: "from_altamira",
		Lon: ptr(-53.0), Lat: ptr(-3.5)}
	video := &videoframe.Video{URL: "https://youtu.be/aaaaaaaaaaa", Platform: "youtube", PublishedDate: "2019-04-01"}
	// Saved out of order: the later day first.
	firstAnswer := answer("2019-03-20", exact)
	recoveryVehicleID := 3
	firstAnswer.Annotations = &videoframe.AnnotationSet{
		Version: videoframe.AnnotationFormatVersion,
		Instances: []videoframe.AnnotationInstance{
			{ID: 1, ClassKey: "atv", Shape: videoframe.AnnotationShape{
				Kind: "box", X: 0, Y: 0, Width: 2, Height: 2,
			}, VehicleStatus: "stuck", RecoveryVehicleID: &recoveryVehicleID,
				Interventions: []string{"machine_grading"}},
			{ID: 2, ClassKey: "person", Shape: videoframe.AnnotationShape{
				Kind: "mask", Strokes: []videoframe.AnnotationStroke{{
					Points: []videoframe.AnnotationPoint{{X: 1, Y: 1}}, Radius: 0.5,
				}},
			}},
			{
				ID: 3, ClassKey: "tractor", VehicleStatus: "passing", Difficulty: "normal",
				Shape: videoframe.AnnotationShape{Kind: "box", X: 3, Y: 3, Width: 1, Height: 1},
			},
		},
	}
	f1, err := p.SaveFrame(annotation.FrameDraft{Video: video, OffsetS: 10, ImagePath: img, Blurred: true,
		NewSiteLabel: "stream crossing", Answer: firstAnswer}, refs)
	if err != nil {
		t.Fatal(err)
	}
	if _, err := p.SaveFrame(annotation.FrameDraft{VideoID: &f1.VideoID, OffsetS: 5, ImagePath: img, Blurred: true,
		SiteID: &f1.SiteID, Answer: answer("2019-03-17", byMunicipality)}, refs); err != nil {
		t.Fatal(err)
	}
	if _, err := p.SaveFrame(annotation.FrameDraft{VideoID: &f1.VideoID, OffsetS: 90, ImagePath: img, Blurred: true,
		NewSiteLabel: "hill", Answer: answer(videoframe.Unknown, byMunicipality)}, refs); err != nil {
		t.Fatal(err)
	}
	return p
}

func readCSV(t *testing.T, path string) []map[string]string {
	t.Helper()
	f, err := os.Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = f.Close() }()
	rows, err := csv.NewReader(f).ReadAll()
	if err != nil {
		t.Fatal(err)
	}
	var out []map[string]string
	for _, r := range rows[1:] {
		m := map[string]string{}
		for i, h := range rows[0] {
			m[h] = r[i]
		}
		out = append(out, m)
	}
	return out
}

func annotationsFromJSON(t *testing.T, text string) *videoframe.AnnotationSet {
	t.Helper()
	var set videoframe.AnnotationSet
	if err := json.Unmarshal([]byte(text), &set); err != nil {
		t.Fatal(err)
	}
	return &set
}

func TestFramesOfOneSiteOnDifferentDaysComeOutAsOneSequence(t *testing.T) {
	p := videoProject(t)
	frames, err := p.Frames()
	if err != nil {
		t.Fatal(err)
	}
	value := 18.5
	exact := 0.0
	_, err = p.AddFrameClimate(climate.Snapshot{
		FrameID: frames[0].ID, Revision: frames[0].Revision, RetrievedAt: "2026-12-06T00:00:00Z",
		RecordedDate: frames[0].Answer.RecordedDate, Latitude: frames[0].Answer.Place.Lat,
		Longitude: frames[0].Answer.Place.Lon, PointSource: "coordinates",
		PointUncertaintyKm: &exact, Status: "partial",
		Sources: []climate.Source{{
			Dataset: "GPM IMERG Final", Version: "V07", Provider: "NASA GES DISC",
			Resolution: "0.1°, 30-minute", Attribution: "NASA GPM IMERG", License: "NASA data",
			Status: "available",
		}},
		Measurements: []climate.Measurement{{
			Key: "precip_24h", Label: "Precipitation, previous full day", Value: &value, Unit: "mm",
			Period: "complete local calendar day before recording date", Source: "GPM IMERG Final",
		}},
	})
	if err != nil {
		t.Fatal(err)
	}
	res, err := WriteVideoFrames(p, filepath.Join(t.TempDir(), "video_frames"))
	if err != nil {
		t.Fatal(err)
	}
	rows := readCSV(t, filepath.Join(res.Dir, FramesCSV))
	if len(rows) != 3 {
		t.Fatalf("%d rows", len(rows))
	}
	first, second, other := rows[0], rows[1], rows[2]
	climateRows := readCSV(t, filepath.Join(res.Dir, FrameClimateCSV))
	if len(climateRows) != 1 || climateRows[0]["frame_id"] != strconv.FormatInt(frames[0].ID, 10) ||
		climateRows[0]["metric_key"] != "precip_24h" || climateRows[0]["value"] != "18.500" ||
		climateRows[0]["dataset"] != "GPM IMERG Final" || climateRows[0]["observation_id"] == "" ||
		climateRows[0]["point_source"] != "coordinates" || climateRows[0]["point_uncertainty_km"] != "0.0" {
		t.Fatalf("frame climate export: %v", climateRows)
	}
	if first["site_id"] != second["site_id"] || first["site_position"] != "1" || second["site_position"] != "2" ||
		first["recorded_date"] != "2019-03-17" || second["days_since_previous_in_site"] != "3" {
		t.Fatalf("the site's sequence: %v / %v", first, second)
	}
	if other["site_id"] == first["site_id"] || other["site_position"] != "1" || other["recorded_date_known"] != "0" {
		t.Fatalf("the other site: %v", other)
	}
	// Only the exact place carries coordinates.
	if first["lon"] != "" || second["lon"] != "-53" || second["road_km"] != "2600.000" || second["km_stated"] != "147" {
		t.Fatalf("places: %v / %v", first, second)
	}
	if second["stuck_atv"] != "1" || second["stuck_atv_count"] != "1" ||
		second["stuck_truck_loaded"] != "0" || second["stuck_car"] != "0" ||
		second["municipality_names"] != "Uruará" || second["test_period"] != "0" ||
		second["intervention_towed_by_tractor"] != "1" || second["intervention_machine_grading"] != "1" ||
		second["intervention_people_pushing"] != "0" {
		t.Fatalf("answer columns: %v", second)
	}
	if second["observations"] != "A motorcycle falls in the ruts; the driver says the stretch has been like this for a week." {
		t.Fatalf("observations: %q", second["observations"])
	}
	currentAnnotations := annotationsFromJSON(t, second["annotations_json"])
	if currentAnnotations.Version != videoframe.AnnotationFormatVersion ||
		len(currentAnnotations.Instances) != 3 ||
		currentAnnotations.Instances[0].RecoveryVehicleID == nil ||
		*currentAnnotations.Instances[0].RecoveryVehicleID != 3 ||
		currentAnnotations.Instances[1].Shape.Strokes[0].Radius != 0.5 {
		t.Fatalf("current frame annotations: %+v", currentAnnotations)
	}
	if first["annotations_json"] != "" {
		t.Fatalf("frame without annotations exported %q", first["annotations_json"])
	}
	if second["passing_car"] != "0" {
		t.Fatalf("the car without a passing instance is marked: %v", second)
	}
	history := readCSV(t, filepath.Join(res.Dir, FrameHistoryCSV))
	if len(history) == 0 || history[0]["frame_id"] != second["frame_id"] ||
		annotationsFromJSON(t, history[0]["annotations_json"]).Instances[0].ClassKey != "atv" {
		t.Fatalf("frame history annotations: %v", history)
	}
	vehicles := readCSV(t, filepath.Join(res.Dir, FrameVehiclesCSV))
	var grades []string
	for _, v := range vehicles {
		if v["frame_id"] == second["frame_id"] {
			grades = append(grades, v["group"]+" "+v["kind"]+" "+v["difficulty"]+" "+v["count"])
		}
	}
	if strings.Join(grades, " | ") != "stuck atv  1 | passing tractor normal 1" {
		t.Fatalf("frame_vehicles.csv rows of a frame: %v", grades)
	}
	sites := readCSV(t, filepath.Join(res.Dir, SitesCSV))
	if len(sites) != 2 || sites[0]["frames"] != "2" || sites[0]["days_spanned"] != "3" ||
		sites[0]["finest_precision"] != videoframe.PrecisionExactKm || sites[0]["lon"] != "-53" || sites[1]["lon"] != "" {
		t.Fatalf("sites: %v", sites)
	}
	g, err := gpkg.Open(filepath.Join(res.Dir, FramesGPKG))
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = g.Close() }()
	tab, err := g.Table("frames")
	if err != nil || len(tab.Rows) != 3 {
		t.Fatalf("frames layer: %v", err)
	}
	points := 0
	for _, r := range tab.Rows {
		if r.Position != nil {
			points++
		}
	}
	if points != 1 {
		t.Fatalf("%d frames drawn as points, want only the exact one", points)
	}
	annotationColumn := -1
	for i, column := range tab.Columns {
		if column.Name == "annotations_json" {
			annotationColumn = i
			break
		}
	}
	if annotationColumn < 0 {
		t.Fatal("the GeoPackage has no annotations_json column")
	}
	foundAnnotations := false
	for _, row := range tab.Rows {
		if row.Values[0] != second["frame_id"] {
			continue
		}
		text, ok := row.Values[annotationColumn].(string)
		if !ok || annotationsFromJSON(t, text).Instances[1].ClassKey != "person" {
			t.Fatalf("GeoPackage annotation value = %#v", row.Values[annotationColumn])
		}
		foundAnnotations = true
	}
	if !foundAnnotations {
		t.Fatal("the GeoPackage has no row for the annotated frame")
	}
	var side struct {
		SchemaVersion int `json:"schema_version"`
		Files         []struct {
			Name   string `json:"name"`
			SHA256 string `json:"sha256"`
		} `json:"files"`
	}
	b, err := os.ReadFile(filepath.Join(res.Dir, ExportSidecar))
	if err != nil {
		t.Fatal(err)
	}
	if err := json.Unmarshal(b, &side); err != nil || side.SchemaVersion != annotation.SchemaVersion() || len(side.Files) != 6 {
		t.Fatalf("sidecar = %s, %v", b, err)
	}
	if h, err := hashFile(filepath.Join(res.Dir, FramesCSV)); err != nil || h.SHA256 != side.Files[0].SHA256 {
		t.Fatal("the sidecar's hash of frames.csv is not the file's")
	}
}

func TestExportingTheSameProjectTwiceGivesTheSameBytes(t *testing.T) {
	p := videoProject(t)
	parent := filepath.Join(t.TempDir(), "video_frames")
	a, err := WriteVideoFrames(p, parent)
	if err != nil {
		t.Fatal(err)
	}
	b, err := WriteVideoFrames(p, parent)
	if err != nil {
		t.Fatal(err)
	}
	if a.Dir == b.Dir {
		t.Fatal("two exports went to one folder")
	}
	for _, name := range a.Files {
		x, err1 := os.ReadFile(filepath.Join(a.Dir, name))
		y, err2 := os.ReadFile(filepath.Join(b.Dir, name))
		if err1 != nil || err2 != nil || !bytes.Equal(x, y) {
			t.Errorf("%s differs between two exports of the same project", name)
		}
	}
}
