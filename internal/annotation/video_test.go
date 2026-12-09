package annotation

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"terra-ground-truth/internal/climate"
	"terra-ground-truth/internal/municipality"
	"terra-ground-truth/internal/road"
	"terra-ground-truth/internal/videoframe"
)

func ptr[T any](v T) *T { return &v }

func square(x, y, h float64) []float64 {
	return []float64{x - h, y - h, x - h, y + h, x + h, y + h, x + h, y - h, x - h, y - h}
}

/*
newVideoProject makes a video-frame project whose references hold two open
municipalities and a reserved one, side by side on a road at 3.5° S whose km
runs from 2500 at 54° W to 2700 at 52° W, and a blurred frame image to add.
*/
func newVideoProject(t *testing.T) (*Project, *videoframe.References, string) {
	t.Helper()
	dir := t.TempDir()
	reserve := filepath.Join(dir, "reserve.csv")
	line := filepath.Join(dir, "path_vertices.csv")
	zipPath := filepath.Join(dir, "municipalities.zip")
	img := filepath.Join(dir, "frame.png")
	for path, body := range map[string][]byte{
		reserve: []byte("municipality_code,municipality_name,state\n1500003,Closed Town,PA\n"),
		line:    []byte("lon,lat,km\n-54,-3.5,2500\n-52,-3.5,2700\n-50,-3.5,2900\n"),
		zipPath: []byte("stands in for the boundary file, whose hash is all the project keeps"),
		img:     pngBytes(t, 40, 30),
	} {
		if err := os.WriteFile(path, body, 0o644); err != nil {
			t.Fatal(err)
		}
	}
	var vs VideoSettings
	for path, dst := range map[string]*Source{reserve: &vs.Reserve, line: &vs.Road, zipPath: &vs.Boundaries} {
		s, err := HashFile(path)
		if err != nil {
			t.Fatal(err)
		}
		*dst = s
	}
	p, err := CreateVideo(filepath.Join(dir, "project"), "frames", "A", vs)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = p.Close() })
	b, err := municipality.NewBoundaries([]municipality.Polygon{
		{Municipality: municipality.Municipality{Code: "1500001", Name: "Uruará", State: "PA"}, Rings: [][]float64{square(-53.5, -3.5, 0.5)}},
		{Municipality: municipality.Municipality{Code: "1500002", Name: "Medicilândia", State: "PA"}, Rings: [][]float64{square(-52.5, -3.5, 0.5)}},
		{Municipality: municipality.Municipality{Code: "1500003", Name: "Closed Town", State: "PA"}, Rings: [][]float64{square(-51.5, -3.5, 0.5)}},
	})
	if err != nil {
		t.Fatal(err)
	}
	r, err := municipality.ReadReserve(reserve)
	if err != nil {
		t.Fatal(err)
	}
	l, err := road.ReadLine(line)
	if err != nil {
		t.Fatal(err)
	}
	return p, &videoframe.References{Boundaries: b, Reserve: r, Road: l}, img
}

func answerAt(place videoframe.Place, date string) videoframe.Answer {
	return videoframe.Answer{
		RecordedDate: date, RecordedTime: "19:00", DateSource: "stated_in_video", Place: place,
		Mechanism: "mud", Surface: "wet", StandingWater: "yes", RutDepth: "above_half",
		VehiclesStuck:   []videoframe.VehicleCount{{Kind: "school_bus", Count: ptr(1)}},
		VehiclesPassing: []videoframe.VehicleCount{{Kind: "pickup_4x4", Difficulty: []videoframe.GradeCount{{Grade: "slipping"}}}},
		Interventions:   []string{"towed_by_tractor"},
	}
}

var (
	inUruara   = videoframe.Place{Precision: videoframe.PrecisionMunicipality, Municipalities: []string{"1500001"}}
	inReserved = videoframe.Place{Precision: videoframe.PrecisionExactKm, Lon: ptr(-51.4), Lat: ptr(-3.5)}
)

func newDraft(img string, place videoframe.Place, date string) FrameDraft {
	return FrameDraft{
		Video: &videoframe.Video{URL: "https://youtu.be/aaaaaaaaaaa", Platform: "youtube",
			PublishedAsShown: "Mar 3, 2019", PublishedDate: "2019-03-03"},
		OffsetS: 75, ImagePath: img, Blurred: true, NewSiteLabel: "mud trap at the stream", Answer: answerAt(place, date),
	}
}

func count(t *testing.T, p *Project, table string) int {
	t.Helper()
	var n int
	if err := p.db.QueryRow(`SELECT count(*) FROM ` + table).Scan(&n); err != nil {
		t.Fatal(err)
	}
	return n
}

func framesOnDisk(t *testing.T, p *Project) int {
	t.Helper()
	n := 0
	_ = filepath.WalkDir(filepath.Join(p.Dir(), ImagesDir), func(_ string, d fs.DirEntry, err error) error {
		if err == nil && !d.IsDir() {
			n++
		}
		return nil
	})
	return n
}

func TestAFrameIsSavedWithItsVideoSiteImageAndAHistoryRow(t *testing.T) {
	p, refs, img := newVideoProject(t)
	d := newDraft(img, inUruara, "2019-03-01")
	d.Annotator = "Ana"
	f, err := p.SaveFrame(d, refs)
	if err != nil {
		t.Fatal(err)
	}
	if f.Revision != 1 || !f.Blurred || f.OffsetS != 75 || f.SiteLabel != "mud trap at the stream" ||
		f.TestPeriod.InTest || len(f.Found) != 1 || f.Found[0].Name != "Uruará" || f.Annotator != "Ana" {
		t.Fatalf("saved frame = %+v", f)
	}
	if !strings.HasPrefix(f.Image.Path, "images/frames/") || f.Image.Width == nil || *f.Image.Width != 40 {
		t.Fatalf("image = %+v", f.Image)
	}
	if _, err := os.Stat(filepath.Join(p.Dir(), filepath.FromSlash(f.Image.Path))); err != nil {
		t.Fatal(err)
	}
	h, err := p.FrameHistory(f.ID)
	if err != nil || len(h) != 1 || h[0].Answer.Mechanism != "mud" {
		t.Fatalf("history = %+v, %v", h, err)
	}
	info, err := p.Info()
	if err != nil || info.Kind != KindVideoFrames || info.SourceStatus != SourceNone || info.Video == nil ||
		info.Video.Reserve.Status != SourceSame {
		t.Fatalf("info = %+v, %v", info, err)
	}
}

func TestFrameAnnotationsSurviveReopeningAndStayWithEachRevision(t *testing.T) {
	p, refs, img := newVideoProject(t)
	first := &videoframe.AnnotationSet{
		Version: videoframe.AnnotationFormatVersion,
		Instances: []videoframe.AnnotationInstance{{
			ID: 1, ClassKey: "person", Shape: videoframe.AnnotationShape{
				Kind: "polygon", Points: []videoframe.AnnotationPoint{
					{X: 2, Y: 3}, {X: 10, Y: 3}, {X: 6, Y: 12},
				},
			},
		}},
	}
	draft := newDraft(img, inUruara, "2019-03-01")
	draft.Answer.Annotations = first
	f, err := p.SaveFrame(draft, refs)
	if err != nil {
		t.Fatal(err)
	}

	recoveryVehicleID := 2
	second := &videoframe.AnnotationSet{
		Version: videoframe.AnnotationFormatVersion,
		Instances: []videoframe.AnnotationInstance{
			{
				ID: 1, ClassKey: "car", VehicleStatus: "stuck",
				RecoveryVehicleID: &recoveryVehicleID,
				Shape:             videoframe.AnnotationShape{Kind: "box", Width: 1, Height: 1},
			},
			{
				ID: 2, ClassKey: "atv", VehicleStatus: "passing", Difficulty: "normal",
				Shape: videoframe.AnnotationShape{
					Kind: "mask", Strokes: []videoframe.AnnotationStroke{{
						Points: []videoframe.AnnotationPoint{{X: 4, Y: 5}, {X: 8, Y: 9}},
						Radius: 3,
					}},
				},
			},
		},
	}
	edit := FrameDraft{FrameID: &f.ID, SiteID: &f.SiteID, Answer: f.Answer}
	edit.Answer.Annotations = second
	f, err = p.SaveFrame(edit, refs)
	if err != nil || f.Revision != 2 {
		t.Fatalf("revised frame = %+v, %v", f, err)
	}
	dir, id := p.Dir(), f.ID
	if err := p.Close(); err != nil {
		t.Fatal(err)
	}

	reopened, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = reopened.Close() })
	got, err := reopened.Frame(id)
	if err != nil || got.Answer.Annotations == nil ||
		len(got.Answer.Annotations.Instances) != 2 ||
		got.Answer.Annotations.Instances[0].RecoveryVehicleID == nil ||
		*got.Answer.Annotations.Instances[0].RecoveryVehicleID != 2 ||
		got.Answer.Annotations.Instances[1].Shape.Kind != "mask" ||
		got.Answer.Annotations.Instances[1].Shape.Strokes[0].Radius != 3 {
		t.Fatalf("reopened frame annotations = %+v, %v", got, err)
	}
	history, err := reopened.FrameHistory(id)
	if err != nil || len(history) != 2 ||
		history[0].Answer.Annotations == nil ||
		history[0].Answer.Annotations.Instances[0].Shape.Kind != "polygon" ||
		history[1].Answer.Annotations == nil ||
		len(history[1].Answer.Annotations.Instances) != 2 ||
		history[1].Answer.Annotations.Instances[0].ClassKey != "car" ||
		history[1].Answer.Annotations.Instances[0].RecoveryVehicleID == nil ||
		*history[1].Answer.Annotations.Instances[0].RecoveryVehicleID != 2 {
		t.Fatalf("annotation history = %+v, %v", history, err)
	}
}

func TestAFrameWithoutTheBlurFlagIsNotSaved(t *testing.T) {
	p, refs, img := newVideoProject(t)
	d := newDraft(img, inUruara, "2019-03-01")
	d.Blurred = false
	if _, err := p.SaveFrame(d, refs); !errors.Is(err, ErrNotBlurred) {
		t.Fatalf("err = %v, want ErrNotBlurred", err)
	}
	if count(t, p, "frame") != 0 || count(t, p, "video") != 0 || framesOnDisk(t, p) != 0 {
		t.Fatal("an unblurred frame left a row or a file")
	}
	// The table refuses it too.
	if _, err := p.db.Exec(`INSERT INTO video (video_key, url, platform, published_as_shown, published_date, created_at)
		VALUES ('k', 'u', 'youtube', '', 'unknown', 'now')`); err != nil {
		t.Fatal(err)
	}
	if _, err := p.db.Exec(`INSERT INTO site (label, created_at) VALUES ('s', 'now')`); err != nil {
		t.Fatal(err)
	}
	if _, err := p.db.Exec(`INSERT INTO frame (video_id, offset_s, image_path, image_sha256, image_bytes, blurred,
		site_id, answer, found, outside_boundaries, test_period, test_period_reason, annotator, created_at, updated_at,
		revision) VALUES (1, 0, 'x', 'x', 1, 0, 1, '{}', '[]', 0, 0, '', 'A', 'now', 'now', 1)`); err == nil {
		t.Fatal("the frame table took a frame not marked blurred")
	}
}

func TestASavedFrameCanBeReblurredWithoutOverwritingItsImage(t *testing.T) {
	p, refs, img := newVideoProject(t)
	first, err := p.SaveFrame(newDraft(img, inUruara, "2019-03-01"), refs)
	if err != nil {
		t.Fatal(err)
	}
	oldPath := filepath.Join(p.dir, filepath.FromSlash(first.Image.Path))
	corrected := filepath.Join(t.TempDir(), "corrected.png")
	if err := os.WriteFile(corrected, pngBytes(t, 40, 30), 0o644); err != nil {
		t.Fatal(err)
	}
	d := FrameDraft{
		FrameID: &first.ID, ImagePath: corrected, SiteID: &first.SiteID, Answer: first.Answer,
	}
	if _, err := p.SaveFrame(d, refs); !errors.Is(err, ErrNotBlurred) {
		t.Fatalf("unconfirmed replacement error = %v, want ErrNotBlurred", err)
	}
	if got, err := p.Frame(first.ID); err != nil || got.Revision != first.Revision || got.Image.Path != first.Image.Path {
		t.Fatalf("unconfirmed image replacement changed the frame: %+v, %v", got, err)
	}

	d.Blurred = true
	updated, err := p.SaveFrame(d, refs)
	if err != nil {
		t.Fatal(err)
	}
	if updated.Revision != first.Revision+1 || updated.Image.Path == first.Image.Path || !updated.Blurred {
		t.Fatalf("updated frame = %+v", updated)
	}
	for _, path := range []string{
		oldPath,
		filepath.Join(p.dir, filepath.FromSlash(updated.Image.Path)),
	} {
		if _, err := os.Stat(path); err != nil {
			t.Fatalf("image version %s is unavailable: %v", path, err)
		}
	}
	var oldPathInHistory, removedAt string
	var oldRevision int
	if err := p.db.QueryRow(`SELECT revision, image_path, removed_at FROM frame_image_history WHERE frame_id = ?`,
		first.ID).Scan(&oldRevision, &oldPathInHistory, &removedAt); err != nil {
		t.Fatal(err)
	}
	if oldRevision != first.Revision || oldPathInHistory != first.Image.Path || removedAt == "" {
		t.Fatalf("replaced image history = revision %d, path %q, removed_at %q",
			oldRevision, oldPathInHistory, removedAt)
	}
	history, err := p.FrameHistory(first.ID)
	if err != nil || len(history) != 2 || history[1].Revision != updated.Revision {
		t.Fatalf("frame answer history = %+v, %v", history, err)
	}
	for _, stmt := range []string{
		`UPDATE frame_image_history SET removed_at = 'later'`,
		`DELETE FROM frame_image_history`,
	} {
		if _, err := p.db.Exec(stmt); err == nil {
			t.Errorf("%s was allowed", stmt)
		}
	}
}

func TestAnExactKmFromAltamiraFillsTheMunicipalityAtItsCalibratedPoint(t *testing.T) {
	p, refs, img := newVideoProject(t)
	place := videoframe.Place{
		Precision: videoframe.PrecisionExactKm, Km: ptr(170.0), KmReference: "from_altamira",
		StretchFrom: "Uruará", StretchTo: "Medicilândia",
	}
	d := newDraft(img, place, "2019-03-04")
	check := p.CheckFrame(d, refs)
	if check.PlaceError != "" || check.Place == nil {
		t.Fatalf("check = %+v", check)
	}
	if len(check.Place.Found) != 1 || check.Place.Found[0].Code != "1500002" {
		t.Fatalf("municipalities at the calibrated point = %+v", check.Place.Found)
	}
	if len(check.Place.Municipalities) != 1 || check.Place.Municipalities[0] != "1500002" {
		t.Fatalf("place municipalities = %v", check.Place.Municipalities)
	}

	saved, err := p.SaveFrame(d, refs)
	if err != nil {
		t.Fatal(err)
	}
	if len(saved.Answer.Place.Municipalities) != 1 || saved.Answer.Place.Municipalities[0] != "1500002" {
		t.Fatalf("saved place municipalities = %v", saved.Answer.Place.Municipalities)
	}

	unlocated := place
	unlocated.KmReference = "other"
	if got := p.CheckFrame(newDraft(img, unlocated, "2019-03-04"), refs); got.Place == nil {
		if got.PlaceError != videoframe.ErrNoMunicipality.Error() {
			t.Fatalf("unlocated km error = %q", got.PlaceError)
		}
	} else {
		t.Fatalf("an uncalibrated km inferred a municipality: %+v", got.Place)
	}

	reserved := place
	reserved.Km = ptr(220.0)
	if got := p.CheckFrame(newDraft(img, reserved, "2019-03-04"), refs); !got.Reserved || got.Place != nil {
		t.Fatalf("reserved municipality at calibrated point = %+v", got)
	}

	wrongMunicipality := place
	wrongMunicipality.Municipalities = []string{"1500001"}
	if got := p.CheckFrame(newDraft(img, wrongMunicipality, "2019-03-04"), refs); got.Place != nil ||
		!strings.Contains(got.PlaceError, "not in the municipality chosen") {
		t.Fatalf("a municipality that disagrees with the calibrated point was accepted: %+v", got)
	}
}

func TestAPlaceInAReservedMunicipalityIsRefusedAndNothingIsStored(t *testing.T) {
	p, refs, img := newVideoProject(t)
	for name, place := range map[string]videoframe.Place{
		"coordinates": inReserved,
		"chosen":      {Precision: videoframe.PrecisionMunicipality, Municipalities: []string{"1500003"}},
	} {
		check := p.CheckFrame(newDraft(img, place, "2019-03-01"), refs)
		if !check.Reserved || check.Place != nil || check.TestPeriod != nil || strings.Contains(check.PlaceError, "Closed Town") {
			t.Fatalf("%s: check = %+v", name, check)
		}
		_, err := p.SaveFrame(newDraft(img, place, "2019-03-01"), refs)
		if !errors.Is(err, videoframe.ErrReserved) || strings.Contains(err.Error(), "Closed Town") {
			t.Fatalf("%s: err = %v, want ErrReserved without the name", name, err)
		}
	}
	for _, table := range []string{"video", "site", "frame", "frame_history"} {
		if n := count(t, p, table); n != 0 {
			t.Fatalf("a refused place left %d rows in %s", n, table)
		}
	}
	if framesOnDisk(t, p) != 0 {
		t.Fatal("a refused place left an image in the project folder")
	}
	// A saved frame cannot be moved into the reserve either.
	f, err := p.SaveFrame(newDraft(img, inUruara, "2019-03-01"), refs)
	if err != nil {
		t.Fatal(err)
	}
	edit := FrameDraft{FrameID: &f.ID, SiteID: &f.SiteID, Answer: answerAt(inReserved, "2019-03-01")}
	if _, err := p.SaveFrame(edit, refs); !errors.Is(err, videoframe.ErrReserved) {
		t.Fatalf("moving a frame into the reserve: %v", err)
	}
	if h, _ := p.FrameHistory(f.ID); len(h) != 1 {
		t.Fatalf("the refused change added a revision: %d rows", len(h))
	}
}

func TestAFrameOfTheTestYearsNeedsTheAnnotatorsChoiceAndKeepsTheFlag(t *testing.T) {
	p, refs, img := newVideoProject(t)
	d := newDraft(img, inUruara, "2025-02-10")
	check := p.CheckFrame(d, refs)
	if check.TestPeriod == nil || !check.TestPeriod.InTest {
		t.Fatalf("check = %+v", check)
	}
	var tpe *TestPeriodError
	if _, err := p.SaveFrame(d, refs); !errors.As(err, &tpe) || !strings.Contains(tpe.Reason, "2025") {
		t.Fatalf("err = %v, want a TestPeriodError", err)
	}
	if count(t, p, "frame") != 0 || framesOnDisk(t, p) != 0 {
		t.Fatal("a frame of the test years was stored before the choice")
	}
	d.AcceptTestPeriod = true
	f, err := p.SaveFrame(d, refs)
	if err != nil {
		t.Fatal(err)
	}
	if !f.TestPeriod.InTest || f.TestPeriodAcceptedAt == nil {
		t.Fatalf("saved frame = %+v", f.FrameState)
	}
	// A later change keeps the choice, and a frame placed at road km
	// 2,600 in 2024 falls in the weeks already seen.
	edit := FrameDraft{FrameID: &f.ID, SiteID: &f.SiteID, Answer: answerAt(inUruara, "2025-02-10")}
	edit.Answer.Surface = "raining"
	g, err := p.SaveFrame(edit, refs)
	if err != nil || g.Revision != 2 || *g.TestPeriodAcceptedAt != *f.TestPeriodAcceptedAt {
		t.Fatalf("edit = %+v, %v", g, err)
	}
	seen := newDraft(img, videoframe.Place{Precision: videoframe.PrecisionExactKm, Lon: ptr(-52.9), Lat: ptr(-3.5)}, "2024-12-19")
	seen.Video.URL = "https://youtu.be/bbbbbbbbbbb"
	s, err := p.SaveFrame(seen, refs)
	if err != nil || s.TestPeriod.InTest || s.RoadKm == nil {
		t.Fatalf("a frame of 2024 at road km 2,610: %+v, %v", s, err)
	}
}

func TestASaveThatChangesNothingAddsNoRevision(t *testing.T) {
	p, refs, img := newVideoProject(t)
	f, err := p.SaveFrame(newDraft(img, inUruara, "2019-03-01"), refs)
	if err != nil {
		t.Fatal(err)
	}
	same := FrameDraft{FrameID: &f.ID, SiteID: &f.SiteID, Answer: answerAt(inUruara, "2019-03-01")}
	g, err := p.SaveFrame(same, refs)
	if err != nil || g.Revision != 1 {
		t.Fatalf("same answer: %+v, %v", g, err)
	}
	if h, _ := p.FrameHistory(f.ID); len(h) != 1 {
		t.Fatalf("history has %d rows", len(h))
	}
	// The same video named again is refused, so a frame is never filed
	// under a second copy of its video.
	again := newDraft(img, inUruara, "2019-03-01")
	again.Video.URL = "https://www.youtube.com/watch?v=aaaaaaaaaaa"
	if _, err := p.SaveFrame(again, refs); err == nil {
		t.Fatal("a second copy of a saved video was accepted")
	}
}

func TestTheVideoTablesRefuseChangesAndTheirHistoryOnlyGrows(t *testing.T) {
	p, refs, img := newVideoProject(t)
	if _, err := p.SaveFrame(newDraft(img, inUruara, "2019-03-01"), refs); err != nil {
		t.Fatal(err)
	}
	for _, stmt := range []string{
		`UPDATE frame_history SET answer = '{}'`,
		`DELETE FROM frame_history`,
		`UPDATE video SET url = 'x'`,
		`DELETE FROM video`,
		`UPDATE site SET label = 'x'`,
		`DELETE FROM site`,
		`UPDATE frame SET image_path = 'x'`,
		`UPDATE frame SET blurred = 0`,
		`DELETE FROM frame`,
	} {
		if _, err := p.db.Exec(stmt); err == nil {
			t.Errorf("%s was allowed", stmt)
		}
	}
	// annotation_history refuses even when it has rows to change.
	if _, err := p.db.Exec(`INSERT INTO annotation_history (layer, fid, revision, category, reference_label, notes,
		annotator, saved_at) VALUES ('l', 1, 1, 'present', '', '', 'A', 'now')`); err != nil {
		t.Fatal(err)
	}
	for _, stmt := range []string{`UPDATE annotation_history SET notes = 'x'`, `DELETE FROM annotation_history`} {
		if _, err := p.db.Exec(stmt); err == nil {
			t.Errorf("%s was allowed", stmt)
		}
	}
}

func TestAPointsProjectGainsTheEmptyVideoTablesAndStaysAProjectOfPoints(t *testing.T) {
	dir := writeVersion1Project(t)
	p, err := Open(dir)
	if err != nil {
		t.Fatal(err)
	}
	defer func() { _ = p.Close() }()
	info, err := p.Info()
	if err != nil || info.Kind != KindPoints || info.Video != nil {
		t.Fatalf("info = %+v, %v", info, err)
	}
	if frames, err := p.Frames(); err != nil || len(frames) != 0 {
		t.Fatalf("frames = %v, %v", frames, err)
	}
	r, err := p.Record("schools", 1)
	if err != nil || r.Annotation.Category != "present" {
		t.Fatalf("the answer of the upgraded project = %+v, %v", r, err)
	}
	if _, err := p.Save(Draft{Layer: "schools", FID: 1, Category: "absent"}, Snapshot{}); err != nil {
		t.Fatal(err)
	}
	r, _ = p.Record("schools", 1)
	if r.Annotation.FirstCategory != "present" || r.Revisions != 2 {
		t.Fatalf("after a save: %+v", r)
	}
}

func TestTheFrameInProgressIsKeptWithoutAReservedPlace(t *testing.T) {
	p, refs, _ := newVideoProject(t)
	if text, err := p.FrameDraftText(); err != nil || text != "" {
		t.Fatalf("a new project has a draft: %q, %v", text, err)
	}
	open := `{"offsetText":"30:06","municipalities":[{"code":"1500001","name":"Uruará","state":"PA"}],` +
		`"answer":{"mechanism":"mud","place":{"precision":"stretch","stretch_from":"Uruará","stretch_to":"Placas"}}}`
	if err := p.WriteFrameDraft(open, refs); err != nil {
		t.Fatal(err)
	}
	text, _ := p.FrameDraftText()
	if !strings.Contains(text, `"stretch_from":"Uruará"`) || !strings.Contains(text, `"offsetText":"30:06"`) {
		t.Fatalf("the open draft was not kept whole: %s", text)
	}
	for name, draft := range map[string]string{
		"listed": `{"municipalities":[{"code":"1500003"}],"answer":{"mechanism":"mud","place":{"precision":"municipality"}}}`,
		"point":  `{"municipalities":[],"coordText":"-3.5, -51.4","answer":{"mechanism":"mud","place":{"precision":"exact_km","lon":-51.4,"lat":-3.5}}}`,
		"name":   `{"municipalities":[],"answer":{"mechanism":"mud","place":{"precision":"stretch","stretch_from":"Closed Town"}}}`,
	} {
		if err := p.WriteFrameDraft(draft, refs); err != nil {
			t.Fatal(err)
		}
		text, _ := p.FrameDraftText()
		if strings.Contains(text, "1500003") || strings.Contains(text, "-51.4") || strings.Contains(text, "Closed Town") ||
			strings.Contains(text, `"place"`) || !strings.Contains(text, `"mechanism":"mud"`) {
			t.Errorf("%s: the draft kept the reserved place or lost the rest: %s", name, text)
		}
	}
	if err := p.WriteFrameDraft("not json", refs); err == nil {
		t.Fatal("a draft that is not JSON was written")
	}
}

func TestFrameClimateObservationsStayAppendOnlyAndKeepTheirSourceRevision(t *testing.T) {
	p, refs, image := newVideoProject(t)
	place := videoframe.Place{
		Precision: videoframe.PrecisionExactKm, Km: ptr(2550.0), KmReference: "from_altamira",
		Lon: ptr(-53.5), Lat: ptr(-3.5), Municipalities: []string{"1500001"},
	}
	frame, err := p.SaveFrame(newDraft(image, place, "2022-05-05"), refs)
	if err != nil {
		t.Fatal(err)
	}
	snapshot := climate.Snapshot{
		FrameID: frame.ID, Revision: frame.Revision, RetrievedAt: "2026-12-06T00:00:00Z",
		Status: "partial",
	}
	added, err := p.AddFrameClimate(snapshot)
	if err != nil {
		t.Fatal(err)
	}
	latest, err := p.LatestFrameClimate(frame.ID)
	if err != nil || latest == nil || latest.ID != added.ID || latest.Snapshot.Status != "partial" {
		t.Fatalf("latest climate observation = %+v, %v", latest, err)
	}
	next, err := p.AddFrameClimate(climate.Snapshot{
		FrameID: frame.ID, Revision: frame.Revision, RetrievedAt: "2026-12-07T00:00:00Z",
		Status: "available",
	})
	if err != nil {
		t.Fatal(err)
	}
	latest, err = p.LatestFrameClimate(frame.ID)
	if err != nil || latest == nil || latest.ID != next.ID || latest.ID <= added.ID {
		t.Fatalf("newest climate observation = %+v, %v", latest, err)
	}
	all, err := p.FrameClimateObservations()
	if err != nil || len(all) != 2 || all[0].FrameID != frame.ID || all[1].FrameID != frame.ID {
		t.Fatalf("climate observations = %+v, %v", all, err)
	}
	if _, err := p.db.Exec(`UPDATE frame SET revision = revision + 1 WHERE id = ?`, frame.ID); err != nil {
		t.Fatal(err)
	}
	latest, err = p.LatestFrameClimate(frame.ID)
	if err != nil || latest == nil || latest.ID != next.ID || latest.Revision != frame.Revision {
		t.Fatalf("latest climate observation did not retain its source revision: %+v, %v", latest, err)
	}
	if _, err := p.AddFrameClimate(climate.Snapshot{
		FrameID: frame.ID, Revision: frame.Revision, RetrievedAt: "2026-12-06T00:00:00Z",
	}); err == nil {
		t.Fatal("climate data for a stale frame revision was stored")
	}
	if _, err := p.db.Exec(`UPDATE frame_climate SET snapshot = '{}'`); err == nil {
		t.Fatal("a climate observation was updated")
	}
	if _, err := p.db.Exec(`DELETE FROM frame_climate`); err == nil {
		t.Fatal("a climate observation was deleted")
	}
}

func TestTheLocalKmCalibrationDefaultsToAltamiraAndCanBeChanged(t *testing.T) {
	p, _, _ := newVideoProject(t)
	vs, err := p.VideoSettings()
	if err != nil {
		t.Fatal(err)
	}
	if got := vs.CalibrationKmZero(); got != DefaultKmZero {
		t.Fatalf("calibration = %v, want the measured default %v", got, DefaultKmZero)
	}
	if err := p.SetVideoKmZero(2490.5); err != nil {
		t.Fatal(err)
	}
	vs, err = p.VideoSettings()
	if err != nil {
		t.Fatal(err)
	}
	if got := vs.CalibrationKmZero(); got != 2490.5 {
		t.Fatalf("calibration after saving = %v, want 2490.5", got)
	}
	if err := p.SetVideoKmZero(-1); err == nil {
		t.Fatal("a negative local km 0 was accepted")
	}
	vs, err = p.VideoSettings()
	if err != nil {
		t.Fatal(err)
	}
	if got := vs.CalibrationKmZero(); got != 2490.5 {
		t.Fatalf("a refused calibration changed the setting to %v", got)
	}
}
