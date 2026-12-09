package annotation

import (
	"bytes"
	"crypto/sha256"
	"database/sql"
	"encoding/hex"
	"encoding/json"
	"errors"
	"fmt"
	"image"
	"io/fs"
	"math"
	"os"
	"path"
	"path/filepath"
	"strings"
	"time"

	"terra-ground-truth/internal/climate"
	"terra-ground-truth/internal/municipality"
	"terra-ground-truth/internal/videoframe"
)

// The kinds of project. A project made before kinds existed has no kind
// row and is a project of points.
const (
	KindPoints      = "points"
	KindVideoFrames = "video_frames"
)

// FramesDir is the folder, inside ImagesDir, that holds video frames.
const FramesDir = "frames"

// Kind is the project's kind.
func (p *Project) Kind() (string, error) {
	v, err := p.value("kind")
	if errors.Is(err, sql.ErrNoRows) {
		return KindPoints, nil
	}
	return v, err
}

// DefaultKmZero is the road km of local km 0 of the BR-230, counted from
// Altamira, measured from the anchors Brasil Novo 46, Nova Fronteira 80,
// Medicilândia 90 and União da Floresta 120. A project may replace it.
const DefaultKmZero = 2484.4

// VideoSettings are the files a video-frame project checks places against,
// each pinned by its hash, the folder its exports go under, and the road km
// of local km 0.
type VideoSettings struct {
	Road       Source   `json:"road"`
	Reserve    Source   `json:"reserve"`
	Boundaries Source   `json:"boundaries"`
	ExportDir  string   `json:"export_dir"`
	KmZero     *float64 `json:"km_zero,omitempty"`
}

// CalibrationKmZero is the road km of local km 0, or the measured default.
func (vs VideoSettings) CalibrationKmZero() float64 {
	if vs.KmZero != nil {
		return *vs.KmZero
	}
	return DefaultKmZero
}

// Reference is one of those files and whether it is still the one recorded.
type Reference struct {
	Source
	Status        SourceStatus `json:"status"`
	CurrentSHA256 string       `json:"current_sha256"`
}

// VideoState is what a video-frame project shows about its files.
type VideoState struct {
	Road          Reference `json:"road"`
	Reserve       Reference `json:"reserve"`
	Boundaries    Reference `json:"boundaries"`
	ExportDir     string    `json:"export_dir"`
	KmZero        float64   `json:"km_zero"`
	KmZeroDefault float64   `json:"km_zero_default"`
}

// The names of the reference files, as RelinkReference takes them.
const (
	ReferenceRoad       = "road"
	ReferenceReserve    = "reserve"
	ReferenceBoundaries = "boundaries"
)

// CreateVideo makes a video-frame project in dir. It has no GeoPackage:
// places are checked against the three files of vs.
func CreateVideo(dir, name, annotator string, vs VideoSettings) (*Project, error) {
	b, _ := json.Marshal(vs)
	return create(dir, name, Source{}, Settings{Annotator: annotator},
		map[string]string{"kind": KindVideoFrames, "video_settings": string(b)})
}

// VideoSettings are the project's video settings.
func (p *Project) VideoSettings() (VideoSettings, error) {
	var vs VideoSettings
	v, err := p.value("video_settings")
	if err != nil {
		return vs, err
	}
	if err := json.Unmarshal([]byte(v), &vs); err != nil {
		return vs, fmt.Errorf("read video settings: %w", err)
	}
	return vs, nil
}

func (p *Project) setVideoSettings(vs VideoSettings) error {
	b, _ := json.Marshal(vs)
	return p.setValue("video_settings", string(b))
}

func checkReference(s Source) (Reference, error) {
	r := Reference{Source: s}
	cur, err := HashFile(s.Path)
	switch {
	case errors.Is(err, os.ErrNotExist):
		r.Status = SourceMissing
	case err != nil:
		return r, err
	case cur.SHA256 != s.SHA256:
		r.Status, r.CurrentSHA256 = SourceChanged, cur.SHA256
	default:
		r.Status = SourceSame
	}
	return r, nil
}

func (p *Project) videoState() (*VideoState, error) {
	vs, err := p.VideoSettings()
	if err != nil {
		return nil, err
	}
	st := &VideoState{
		ExportDir: vs.ExportDir, KmZero: vs.CalibrationKmZero(), KmZeroDefault: DefaultKmZero,
	}
	for _, c := range []struct {
		src Source
		dst *Reference
	}{{vs.Road, &st.Road}, {vs.Reserve, &st.Reserve}, {vs.Boundaries, &st.Boundaries}} {
		if *c.dst, err = checkReference(c.src); err != nil {
			return nil, err
		}
	}
	return st, nil
}

/*
RelinkReference records a new path for one of the reference files. A file
with a different hash needs acceptChanged, and the previous record is kept
under a reference_before_<time> key, as Relink does for a GeoPackage.
*/
func (p *Project) RelinkReference(which, path string, acceptChanged bool) error {
	vs, err := p.VideoSettings()
	if err != nil {
		return err
	}
	var dst *Source
	switch which {
	case ReferenceRoad:
		dst = &vs.Road
	case ReferenceReserve:
		dst = &vs.Reserve
	case ReferenceBoundaries:
		dst = &vs.Boundaries
	default:
		return fmt.Errorf("%q is not one of the reference files", which)
	}
	cur, err := HashFile(path)
	if err != nil {
		return err
	}
	if cur.SHA256 != dst.SHA256 {
		if !acceptChanged {
			return errors.New("the file has a different SHA-256 from the one the project was made with")
		}
		prev, _ := json.Marshal(map[string]any{"which": which, "file": *dst})
		if err := p.setValue("reference_before_"+now(), string(prev)); err != nil {
			return err
		}
	}
	*dst = cur
	return p.setVideoSettings(vs)
}

// SetVideoExportDir records the folder exports go under.
func (p *Project) SetVideoExportDir(dir string) error {
	vs, err := p.VideoSettings()
	if err != nil {
		return err
	}
	vs.ExportDir = dir
	return p.setVideoSettings(vs)
}

// SetVideoKmZero records the road km of local km 0, the calibration that
// turns the km a video gives into a point on the road line.
func (p *Project) SetVideoKmZero(kmZero float64) error {
	if math.IsNaN(kmZero) || math.IsInf(kmZero, 0) || kmZero < 0 {
		return errors.New("the local km 0 must be a road km from 0")
	}
	vs, err := p.VideoSettings()
	if err != nil {
		return err
	}
	vs.KmZero = &kmZero
	return p.setVideoSettings(vs)
}

// VideoRow is a saved video.
type VideoRow struct {
	ID  int64  `json:"id"`
	Key string `json:"key"`
	videoframe.Video
	CreatedAt string `json:"created_at"`
	Frames    int    `json:"frames"`
}

// Site is one physical place on the road that frames are filmed at.
type Site struct {
	ID        int64  `json:"id"`
	Label     string `json:"label"`
	CreatedAt string `json:"created_at"`
	Frames    int    `json:"frames"`
}

// FrameImage is a frame's picture, kept in the project folder.
type FrameImage struct {
	Path   string `json:"path"`
	SHA256 string `json:"sha256"`
	Bytes  int64  `json:"bytes"`
	Width  *int   `json:"width"`
	Height *int   `json:"height"`
}

// FrameState is what a save stores about the answer of a frame: the answer,
// its place as Resolve found it, and the test-period flag.
type FrameState struct {
	SiteID            int64                       `json:"site_id"`
	Answer            videoframe.Answer           `json:"answer"`
	Found             []municipality.Municipality `json:"found"`
	OutsideBoundaries bool                        `json:"outside_boundaries"`
	RoadKm            *float64                    `json:"road_km"`
	RoadDistanceKm    *float64                    `json:"road_distance_km"`
	TestPeriod        videoframe.TestPeriod       `json:"test_period"`
	// TestPeriodAcceptedAt is when the annotator chose to keep a frame of
	// the test years; nil when the frame is not in them.
	TestPeriodAcceptedAt *string `json:"test_period_accepted_at"`
}

// Frame is a saved frame with its current answer.
type Frame struct {
	ID        int64      `json:"id"`
	VideoID   int64      `json:"video_id"`
	OffsetS   int64      `json:"offset_s"`
	Image     FrameImage `json:"image"`
	Blurred   bool       `json:"blurred"`
	SiteLabel string     `json:"site_label"`
	FrameState
	Annotator string `json:"annotator"`
	// AnnotatorAccount is the id of the TERRA account signed in at the last
	// save, or '' when nobody was or the save came before accounts.
	AnnotatorAccount string `json:"annotator_account"`
	CreatedAt        string `json:"created_at"`
	UpdatedAt        string `json:"updated_at"`
	Revision         int    `json:"revision"`
}

// FrameRevision is one row of frame_history.
type FrameRevision struct {
	ID       int64 `json:"id"`
	FrameID  int64 `json:"frame_id"`
	Revision int   `json:"revision"`
	FrameState
	Annotator        string  `json:"annotator"`
	AnnotatorAccount string  `json:"annotator_account"`
	SavedAt          string  `json:"saved_at"`
	OpenedAt         *string `json:"opened_at"`
}

type FrameClimateObservation struct {
	ID       int64            `json:"id"`
	FrameID  int64            `json:"frame_id"`
	Revision int              `json:"revision"`
	Snapshot climate.Snapshot `json:"snapshot"`
}

// FrameDraft is a frame as the form sends it. A new frame names its video
// (VideoID, or Video for one not saved yet), its offset and its image; a
// saved frame may provide a new blurred image alongside its answer.
type FrameDraft struct {
	FrameID   *int64            `json:"frame_id"`
	VideoID   *int64            `json:"video_id"`
	Video     *videoframe.Video `json:"video"`
	OffsetS   int64             `json:"offset_s"`
	ImagePath string            `json:"image_path"`
	// Blurred says faces and plates in the image are blurred.
	Blurred      bool              `json:"blurred"`
	SiteID       *int64            `json:"site_id"`
	NewSiteLabel string            `json:"new_site_label"`
	Answer       videoframe.Answer `json:"answer"`
	// AcceptTestPeriod is the annotator's choice to keep a frame of the
	// test years, after the warning.
	AcceptTestPeriod bool   `json:"accept_test_period"`
	OpenedAt         string `json:"opened_at"`
	// Account is the id of the TERRA account signed in at the save, set in
	// Go as Draft.Account is; the page cannot send one.
	Account   string `json:"-"`
	Annotator string `json:"-"`
}

// FrameCheck is what the form shows before a save: the place as Resolve
// finds it, or why it is refused, and the test-period flag.
type FrameCheck struct {
	// Reserved is set when the place is in a reserved municipality; no
	// other field then says anything about it.
	Reserved   bool                   `json:"reserved"`
	PlaceError string                 `json:"place_error"`
	Place      *videoframe.Resolved   `json:"place"`
	TestPeriod *videoframe.TestPeriod `json:"test_period"`
}

// TestPeriodError refuses a frame of the test years that the annotator has
// not chosen to keep.
type TestPeriodError struct{ Reason string }

func (e *TestPeriodError) Error() string {
	return "this frame is from the years held out for the test (" + e.Reason + "); confirm to save it with the flag"
}

// ErrNotBlurred refuses a frame image that is not marked blurred.
var ErrNotBlurred = errors.New("mark that faces and plates in the image are blurred; only a blurred image is kept")

// ErrReservedEdit refuses to move a saved frame into a reserved municipality.
var ErrReservedEdit = fmt.Errorf("%w; the frame was saved earlier with an open place, and that answer stays. If it was filmed in a reserved municipality, its file and rows have to be removed by hand", videoframe.ErrReserved)

// videoOf returns the video a draft names: its key and publication date.
func (p *Project) videoOf(q querier, d FrameDraft) (key, published string, err error) {
	if d.VideoID != nil {
		err = q.QueryRow(`SELECT video_key, published_date FROM video WHERE id = ?`, *d.VideoID).Scan(&key, &published)
		if errors.Is(err, sql.ErrNoRows) {
			return "", "", fmt.Errorf("the project has no video %d", *d.VideoID)
		}
		return key, published, err
	}
	if d.Video == nil {
		return "", "", errors.New("choose the video the frame is from, or give a new one")
	}
	v := *d.Video
	key, err = v.Check()
	if err != nil {
		return "", "", err
	}
	var id int64
	switch err := q.QueryRow(`SELECT id FROM video WHERE video_key = ?`, key).Scan(&id); {
	case err == nil:
		return "", "", errors.New("this video is already in the project; choose it from the list")
	case !errors.Is(err, sql.ErrNoRows):
		return "", "", fmt.Errorf("check the video: %w", err)
	}
	return key, v.PublishedDate, nil
}

func (p *Project) resolveFramePlace(place videoframe.Place, refs *videoframe.References) (videoframe.Resolved, error) {
	if place.Precision == videoframe.PrecisionExactKm &&
		place.Km != nil &&
		place.KmReference == "from_altamira" &&
		place.Lon == nil &&
		refs.Road != nil &&
		refs.Boundaries != nil {
		settings, err := p.VideoSettings()
		if err != nil {
			return videoframe.Resolved{}, fmt.Errorf("resolve frame municipality from km: %w", err)
		}
		lat, lon, _, ok := refs.Point(place, settings.CalibrationKmZero())
		if !ok && len(place.Municipalities) == 0 {
			return videoframe.Resolved{}, fmt.Errorf(
				"%w; the KM counted from Altamira is outside the loaded road line, so check the KM or choose the municipality manually",
				videoframe.ErrNoMunicipality,
			)
		}
		if ok {
			municipality, inside := refs.Boundaries.At(lon, lat)
			if !inside {
				return videoframe.Resolved{}, fmt.Errorf(
					"%w; the calibrated KM is outside the loaded municipal boundaries, so choose the municipality manually",
					videoframe.ErrNoMunicipality,
				)
			}
			if refs.Reserve.Holds(municipality.Code) {
				return videoframe.Resolved{}, videoframe.ErrReserved
			}
			if len(place.Municipalities) == 0 {
				place.Municipalities = []string{municipality.Code}
			} else {
				chosen := false
				for _, code := range place.Municipalities {
					if code == municipality.Code {
						chosen = true
						break
					}
				}
				if !chosen {
					return videoframe.Resolved{}, fmt.Errorf(
						"the KM counted from Altamira locates this frame in %s (%s), not in the municipality chosen; correct the KM or municipality",
						municipality.Name, municipality.State,
					)
				}
			}
		}
	}
	return refs.Resolve(place)
}

/*
state checks a draft and works out what a save of it stores, without
writing anything. The place is resolved first: a reserved place stops here,
before the image, the video or anything else of the draft is looked at.
*/
func (p *Project) state(d *FrameDraft, refs *videoframe.References) (FrameState, error) {
	d.Answer.Normalize()
	if refs == nil {
		return FrameState{}, errors.New("the reference files are not loaded, so places cannot be checked")
	}
	place, err := p.resolveFramePlace(d.Answer.Place, refs)
	if err != nil {
		return FrameState{}, err
	}
	d.Answer.Place = place.Place
	if err := d.Answer.Check(); err != nil {
		return FrameState{}, err
	}
	key, published, err := p.frameVideo(*d)
	if err != nil {
		return FrameState{}, err
	}
	st := FrameState{
		Answer: d.Answer, Found: place.Found, OutsideBoundaries: place.OutsideBoundaries,
		RoadKm: place.RoadKm, RoadDistanceKm: place.RoadDistanceKm,
		TestPeriod: videoframe.FrameTestPeriod(d.Answer.RecordedDate, published, key, place.RoadKm, place.RoadDistanceKm),
	}
	if st.Found == nil {
		st.Found = []municipality.Municipality{}
	}
	return st, nil
}

// CheckFrame tells the form what a save of the draft would store about its
// place and its test period, or why the place is refused. The flag is given
// as soon as the place, the recording date and the video are, whatever the
// rest of the form holds.
func (p *Project) CheckFrame(d FrameDraft, refs *videoframe.References) FrameCheck {
	if refs == nil {
		return FrameCheck{PlaceError: "the reference files are not loaded, so places cannot be checked"}
	}
	d.Answer.Normalize()
	place, err := p.resolveFramePlace(d.Answer.Place, refs)
	if errors.Is(err, videoframe.ErrReserved) {
		return FrameCheck{Reserved: true, PlaceError: videoframe.ErrReserved.Error()}
	}
	if err != nil {
		return FrameCheck{PlaceError: err.Error()}
	}
	out := FrameCheck{Place: &place}
	if videoframe.CheckDate("recording date", d.Answer.RecordedDate) != nil {
		return out
	}
	if key, published, err := p.frameVideo(d); err == nil {
		tp := videoframe.FrameTestPeriod(d.Answer.RecordedDate, published, key, place.RoadKm, place.RoadDistanceKm)
		out.TestPeriod = &tp
	}
	return out
}

// frameVideo returns the key and publication date of the video a draft's
// frame is from: the saved frame's, or the one the draft names.
func (p *Project) frameVideo(d FrameDraft) (key, published string, err error) {
	if d.FrameID == nil {
		return p.videoOf(p.db, d)
	}
	err = p.db.QueryRow(`SELECT v.video_key, v.published_date FROM frame f JOIN video v ON v.id = f.video_id
		WHERE f.id = ?`, *d.FrameID).Scan(&key, &published)
	if errors.Is(err, sql.ErrNoRows) {
		return "", "", fmt.Errorf("the project has no frame %d", *d.FrameID)
	}
	return key, published, err
}

func readFrameImage(file string) ([]byte, string, error) {
	if strings.TrimSpace(file) == "" {
		return nil, "", errors.New("choose the image of the frame")
	}
	st, err := os.Stat(file)
	if err != nil {
		return nil, "", fmt.Errorf("read the frame image: %w", err)
	}
	if st.Size() > MaxImageBytes {
		return nil, "", fmt.Errorf("the image has %d MB; the limit is %d MB", st.Size()>>20, MaxImageBytes>>20)
	}
	data, err := os.ReadFile(file)
	if err != nil {
		return nil, "", fmt.Errorf("read the frame image: %w", err)
	}
	ext, err := imageExtension(data)
	if err != nil {
		return nil, "", err
	}
	return data, ext, nil
}

/*
SaveFrame stores a new frame, or a new revision of a saved one, and adds a
row to frame_history. The place is checked against the reserve before
anything else, and a refused place leaves the project as it was: no video,
site, image or row is written. A new or replacement image needs confirmation
that faces and plates are blurred; replaced images stay in frame_image_history.
A frame of the test years needs AcceptTestPeriod.
*/
func (p *Project) SaveFrame(d FrameDraft, refs *videoframe.References) (*Frame, error) {
	st, err := p.state(&d, refs)
	if err != nil {
		if d.FrameID != nil && errors.Is(err, videoframe.ErrReserved) {
			return nil, ErrReservedEdit
		}
		return nil, err
	}
	t := time.Now().UTC()
	stamp := t.Format(time.RFC3339)
	var prev *Frame
	replaceImage := false
	if d.FrameID != nil {
		if prev, err = p.Frame(*d.FrameID); err != nil {
			return nil, err
		}
		replaceImage = d.ImagePath != "" && d.ImagePath != prev.Image.Path
	} else if !d.Blurred {
		return nil, ErrNotBlurred
	}
	if replaceImage && !d.Blurred {
		return nil, ErrNotBlurred
	}
	if d.SiteID == nil && strings.TrimSpace(d.NewSiteLabel) == "" {
		return nil, errors.New("choose the site the frame shows, or name a new one")
	}
	if st.TestPeriod.InTest {
		switch {
		case prev != nil && prev.TestPeriod.InTest && prev.TestPeriodAcceptedAt != nil:
			st.TestPeriodAcceptedAt = prev.TestPeriodAcceptedAt
		case d.AcceptTestPeriod:
			st.TestPeriodAcceptedAt = &stamp
		default:
			return nil, &TestPeriodError{Reason: st.TestPeriod.Reason}
		}
	}
	var data []byte
	var ext string
	if prev == nil || replaceImage {
		if data, ext, err = readFrameImage(d.ImagePath); err != nil {
			return nil, err
		}
	}

	tx, err := p.db.Begin()
	if err != nil {
		return nil, fmt.Errorf("save frame: %w", err)
	}
	defer func() { _ = tx.Rollback() }()
	if d.SiteID != nil {
		var n int
		if err := tx.QueryRow(`SELECT count(*) FROM site WHERE id = ?`, *d.SiteID).Scan(&n); err != nil || n == 0 {
			return nil, fmt.Errorf("the project has no site %d", *d.SiteID)
		}
		st.SiteID = *d.SiteID
	} else {
		res, err := tx.Exec(`INSERT INTO site (label, created_at) VALUES (?, ?)`, strings.TrimSpace(d.NewSiteLabel), stamp)
		if err != nil {
			return nil, fmt.Errorf("save site: %w", err)
		}
		st.SiteID, _ = res.LastInsertId()
	}
	answer, _ := json.Marshal(st.Answer)
	found, _ := json.Marshal(st.Found)

	var id int64
	revision := 1
	var written string
	defer func() {
		if written != "" {
			_ = os.Remove(written)
		}
	}()
	if prev == nil {
		if d.OffsetS < 0 {
			return nil, errors.New("the time in the video is not before its start")
		}
		videoID, err := p.insertVideo(tx, d, stamp)
		if err != nil {
			return nil, err
		}
		img, abs, err := p.writeFrameFile(videoID, data, ext, t)
		if err != nil {
			return nil, err
		}
		written = abs
		res, err := tx.Exec(`INSERT INTO frame (video_id, offset_s, image_path, image_sha256, image_bytes, image_width,
			image_height, blurred, site_id, answer, found, outside_boundaries, road_km, road_distance_km, test_period,
			test_period_reason, test_period_accepted_at, annotator, annotator_account, created_at, updated_at, revision)
			VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
			videoID, d.OffsetS, img.Path, img.SHA256, img.Bytes, img.Width, img.Height, st.SiteID, string(answer),
			string(found), st.OutsideBoundaries, st.RoadKm, st.RoadDistanceKm, st.TestPeriod.InTest,
			st.TestPeriod.Reason, st.TestPeriodAcceptedAt, d.Annotator, d.Account, stamp, stamp)
		if err != nil {
			return nil, fmt.Errorf("save frame: %w", err)
		}
		id, _ = res.LastInsertId()
	} else {
		id = prev.ID
		if sameState(prev.FrameState, st) && !replaceImage {
			return prev, nil
		}
		revision = prev.Revision + 1
		if replaceImage {
			img, abs, err := p.writeFrameFile(prev.VideoID, data, ext, t)
			if err != nil {
				return nil, err
			}
			written = abs
			if _, err := tx.Exec(`INSERT INTO frame_image_history (frame_id, revision, image_path, image_sha256,
				image_bytes, image_width, image_height, removed_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
				id, prev.Revision, prev.Image.Path, prev.Image.SHA256, prev.Image.Bytes, prev.Image.Width,
				prev.Image.Height, stamp); err != nil {
				return nil, fmt.Errorf("keep replaced frame image: %w", err)
			}
			if _, err := tx.Exec(`UPDATE frame SET image_path = ?, image_sha256 = ?, image_bytes = ?, image_width = ?,
				image_height = ?, site_id = ?, answer = ?, found = ?, outside_boundaries = ?, road_km = ?,
				road_distance_km = ?, test_period = ?, test_period_reason = ?, test_period_accepted_at = ?,
				annotator = ?, annotator_account = ?, updated_at = ?, revision = ? WHERE id = ?`,
				img.Path, img.SHA256, img.Bytes, img.Width, img.Height, st.SiteID, string(answer), string(found),
				st.OutsideBoundaries, st.RoadKm, st.RoadDistanceKm, st.TestPeriod.InTest, st.TestPeriod.Reason,
				st.TestPeriodAcceptedAt, d.Annotator, d.Account, stamp, revision, id); err != nil {
				return nil, fmt.Errorf("save frame: %w", err)
			}
		} else if _, err := tx.Exec(`UPDATE frame SET site_id = ?, answer = ?, found = ?, outside_boundaries = ?, road_km = ?,
			road_distance_km = ?, test_period = ?, test_period_reason = ?, test_period_accepted_at = ?, annotator = ?,
			annotator_account = ?, updated_at = ?, revision = ? WHERE id = ?`,
			st.SiteID, string(answer), string(found), st.OutsideBoundaries, st.RoadKm, st.RoadDistanceKm,
			st.TestPeriod.InTest, st.TestPeriod.Reason, st.TestPeriodAcceptedAt, d.Annotator, d.Account, stamp,
			revision, id); err != nil {
			return nil, fmt.Errorf("save frame: %w", err)
		}
	}
	if _, err := tx.Exec(`INSERT INTO frame_history (frame_id, revision, site_id, answer, found, outside_boundaries,
		road_km, road_distance_km, test_period, test_period_reason, test_period_accepted_at, annotator, annotator_account,
		saved_at, opened_at)
		VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
		id, revision, st.SiteID, string(answer), string(found), st.OutsideBoundaries, st.RoadKm, st.RoadDistanceKm,
		st.TestPeriod.InTest, st.TestPeriod.Reason, st.TestPeriodAcceptedAt, d.Annotator, d.Account, stamp,
		openedAt(d.OpenedAt, t)); err != nil {
		return nil, fmt.Errorf("save frame history: %w", err)
	}
	if err := tx.Commit(); err != nil {
		return nil, fmt.Errorf("save frame: %w", err)
	}
	written = ""
	return p.Frame(id)
}

// sameState reports whether a save would store what is stored already. The
// acceptance time is left out: it follows from the flag.
func sameState(a, b FrameState) bool {
	a.TestPeriodAcceptedAt, b.TestPeriodAcceptedAt = nil, nil
	ja, _ := json.Marshal(a)
	jb, _ := json.Marshal(b)
	return bytes.Equal(ja, jb)
}

func (p *Project) insertVideo(tx *sql.Tx, d FrameDraft, stamp string) (int64, error) {
	if d.VideoID != nil {
		return *d.VideoID, nil
	}
	v := *d.Video
	key, err := v.Check()
	if err != nil {
		return 0, err
	}
	res, err := tx.Exec(`INSERT INTO video (video_key, url, platform, published_as_shown, published_date, file_sha256,
		file_bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
		key, v.URL, v.Platform, v.PublishedAsShown, v.PublishedDate, v.FileSHA256, v.FileBytes, stamp)
	if err != nil {
		return 0, fmt.Errorf("save video: %w", err)
	}
	return res.LastInsertId()
}

// writeFrameFile writes a frame's image under images/frames/<video>/ with a
// name that is never reused, as addImage does for screenshots.
func (p *Project) writeFrameFile(videoID int64, data []byte, ext string, t time.Time) (FrameImage, string, error) {
	folder := path.Join(ImagesDir, FramesDir, fmt.Sprint(videoID))
	if err := os.MkdirAll(filepath.Join(p.dir, filepath.FromSlash(folder)), 0o755); err != nil {
		return FrameImage{}, "", fmt.Errorf("save frame image: %w", err)
	}
	stem := "frame-" + t.Format("20060102T150405.000Z")
	var (
		rel, abs string
		f        *os.File
		err      error
	)
	for n := 1; n <= 100; n++ {
		name := stem + ext
		if n > 1 {
			name = fmt.Sprintf("%s-%d%s", stem, n, ext)
		}
		rel = path.Join(folder, name)
		abs = filepath.Join(p.dir, filepath.FromSlash(rel))
		f, err = os.OpenFile(abs, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
		if !errors.Is(err, fs.ErrExist) {
			break
		}
	}
	if err != nil {
		return FrameImage{}, "", fmt.Errorf("save frame image: %w", err)
	}
	if _, err := f.Write(data); err != nil {
		_ = f.Close()
		_ = os.Remove(abs)
		return FrameImage{}, "", fmt.Errorf("save frame image: %w", err)
	}
	if err := f.Close(); err != nil {
		_ = os.Remove(abs)
		return FrameImage{}, "", fmt.Errorf("save frame image: %w", err)
	}
	sum := sha256.Sum256(data)
	img := FrameImage{Path: rel, SHA256: hex.EncodeToString(sum[:]), Bytes: int64(len(data))}
	if cfg, _, err := image.DecodeConfig(bytes.NewReader(data)); err == nil {
		w, h := cfg.Width, cfg.Height
		img.Width, img.Height = &w, &h
	}
	return img, abs, nil
}

const frameColumns = `f.id, f.video_id, f.offset_s, f.image_path, f.image_sha256, f.image_bytes, f.image_width,
	f.image_height, f.blurred, f.site_id, s.label, f.answer, f.found, f.outside_boundaries, f.road_km,
	f.road_distance_km, f.test_period, f.test_period_reason, f.test_period_accepted_at, f.annotator,
	f.annotator_account, f.created_at, f.updated_at, f.revision`

func scanFrame(s interface{ Scan(...any) error }) (*Frame, error) {
	var f Frame
	var w, h sql.NullInt64
	var answer, found string
	if err := s.Scan(&f.ID, &f.VideoID, &f.OffsetS, &f.Image.Path, &f.Image.SHA256, &f.Image.Bytes, &w, &h,
		&f.Blurred, &f.SiteID, &f.SiteLabel, &answer, &found, &f.OutsideBoundaries, &f.RoadKm, &f.RoadDistanceKm,
		&f.TestPeriod.InTest, &f.TestPeriod.Reason, &f.TestPeriodAcceptedAt, &f.Annotator, &f.AnnotatorAccount,
		&f.CreatedAt, &f.UpdatedAt, &f.Revision); err != nil {
		return nil, err
	}
	if w.Valid && h.Valid {
		wi, hi := int(w.Int64), int(h.Int64)
		f.Image.Width, f.Image.Height = &wi, &hi
	}
	if err := decodeState(answer, found, &f.FrameState); err != nil {
		return nil, err
	}
	return &f, nil
}

func decodeState(answer, found string, st *FrameState) error {
	if err := json.Unmarshal([]byte(answer), &st.Answer); err != nil {
		return fmt.Errorf("read frame answer: %w", err)
	}
	if err := st.Answer.Annotations.Check(); err != nil {
		return fmt.Errorf("read frame annotations: %w", err)
	}
	if err := json.Unmarshal([]byte(found), &st.Found); err != nil {
		return fmt.Errorf("read frame municipalities: %w", err)
	}
	return nil
}

// Frame reads one frame.
func (p *Project) Frame(id int64) (*Frame, error) {
	f, err := scanFrame(p.db.QueryRow(`SELECT `+frameColumns+` FROM frame f JOIN site s ON s.id = f.site_id
		WHERE f.id = ?`, id))
	if errors.Is(err, sql.ErrNoRows) {
		return nil, fmt.Errorf("the project has no frame %d", id)
	}
	if err != nil {
		return nil, fmt.Errorf("read frame %d: %w", id, err)
	}
	return f, nil
}

// Frames lists every frame in the order saved.
func (p *Project) Frames() ([]Frame, error) {
	rows, err := p.db.Query(`SELECT ` + frameColumns + ` FROM frame f JOIN site s ON s.id = f.site_id ORDER BY f.id`)
	if err != nil {
		return nil, fmt.Errorf("read frames: %w", err)
	}
	defer func() { _ = rows.Close() }()
	out := []Frame{}
	for rows.Next() {
		f, err := scanFrame(rows)
		if err != nil {
			return nil, fmt.Errorf("read frames: %w", err)
		}
		out = append(out, *f)
	}
	return out, rows.Err()
}

// Videos lists the saved videos in the order saved, with their frame counts.
func (p *Project) Videos() ([]VideoRow, error) {
	rows, err := p.db.Query(`SELECT v.id, v.video_key, v.url, v.platform, v.published_as_shown, v.published_date,
		v.file_sha256, v.file_bytes, v.created_at, (SELECT count(*) FROM frame f WHERE f.video_id = v.id)
		FROM video v ORDER BY v.id`)
	if err != nil {
		return nil, fmt.Errorf("read videos: %w", err)
	}
	defer func() { _ = rows.Close() }()
	out := []VideoRow{}
	for rows.Next() {
		var v VideoRow
		if err := rows.Scan(&v.ID, &v.Key, &v.URL, &v.Platform, &v.PublishedAsShown, &v.PublishedDate,
			&v.FileSHA256, &v.FileBytes, &v.CreatedAt, &v.Frames); err != nil {
			return nil, fmt.Errorf("read videos: %w", err)
		}
		out = append(out, v)
	}
	return out, rows.Err()
}

// Sites lists the saved sites in the order saved, with their frame counts.
func (p *Project) Sites() ([]Site, error) {
	rows, err := p.db.Query(`SELECT s.id, s.label, s.created_at, (SELECT count(*) FROM frame f WHERE f.site_id = s.id)
		FROM site s ORDER BY s.id`)
	if err != nil {
		return nil, fmt.Errorf("read sites: %w", err)
	}
	defer func() { _ = rows.Close() }()
	out := []Site{}
	for rows.Next() {
		var s Site
		if err := rows.Scan(&s.ID, &s.Label, &s.CreatedAt, &s.Frames); err != nil {
			return nil, fmt.Errorf("read sites: %w", err)
		}
		out = append(out, s)
	}
	return out, rows.Err()
}

// FrameHistory lists the revisions of one frame, or of every frame when id
// is 0, in the order saved.
func (p *Project) FrameHistory(id int64) ([]FrameRevision, error) {
	rows, err := p.db.Query(`SELECT id, frame_id, revision, site_id, answer, found, outside_boundaries, road_km,
		road_distance_km, test_period, test_period_reason, test_period_accepted_at, annotator, annotator_account,
		saved_at, opened_at
		FROM frame_history WHERE ? = 0 OR frame_id = ? ORDER BY id`, id, id)
	if err != nil {
		return nil, fmt.Errorf("read frame history: %w", err)
	}
	defer func() { _ = rows.Close() }()
	out := []FrameRevision{}
	for rows.Next() {
		var r FrameRevision
		var answer, found string
		if err := rows.Scan(&r.ID, &r.FrameID, &r.Revision, &r.SiteID, &answer, &found, &r.OutsideBoundaries,
			&r.RoadKm, &r.RoadDistanceKm, &r.TestPeriod.InTest, &r.TestPeriod.Reason, &r.TestPeriodAcceptedAt,
			&r.Annotator, &r.AnnotatorAccount, &r.SavedAt, &r.OpenedAt); err != nil {
			return nil, fmt.Errorf("read frame history: %w", err)
		}
		if err := decodeState(answer, found, &r.FrameState); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

func (p *Project) AddFrameClimate(snapshot climate.Snapshot) (*FrameClimateObservation, error) {
	data, err := json.Marshal(snapshot)
	if err != nil {
		return nil, fmt.Errorf("encode frame climate observation: %w", err)
	}
	result, err := p.db.Exec(`INSERT INTO frame_climate (frame_id, revision, retrieved_at, snapshot)
		SELECT id, revision, ?, ? FROM frame WHERE id = ? AND revision = ?`,
		snapshot.RetrievedAt, string(data), snapshot.FrameID, snapshot.Revision)
	if err != nil {
		return nil, fmt.Errorf("save frame climate observation: %w", err)
	}
	inserted, err := result.RowsAffected()
	if err != nil {
		return nil, fmt.Errorf("check saved frame climate observation: %w", err)
	}
	if inserted == 0 {
		var currentRevision int
		if err := p.db.QueryRow(`SELECT revision FROM frame WHERE id = ?`, snapshot.FrameID).Scan(&currentRevision); err != nil {
			if errors.Is(err, sql.ErrNoRows) {
				return nil, fmt.Errorf("the project has no frame %d", snapshot.FrameID)
			}
			return nil, fmt.Errorf("check frame %d before saving climate data: %w", snapshot.FrameID, err)
		}
		return nil, errors.New("the frame changed while climate data was being retrieved; save a new climate observation")
	}
	id, err := result.LastInsertId()
	if err != nil {
		return nil, fmt.Errorf("read saved frame climate observation id: %w", err)
	}
	return &FrameClimateObservation{ID: id, FrameID: snapshot.FrameID, Revision: snapshot.Revision, Snapshot: snapshot}, nil
}

func (p *Project) LatestFrameClimate(frameID int64) (*FrameClimateObservation, error) {
	if _, err := p.Frame(frameID); err != nil {
		return nil, err
	}
	var row FrameClimateObservation
	var data string
	err := p.db.QueryRow(`SELECT id, frame_id, revision, snapshot FROM frame_climate
		WHERE frame_id = ? ORDER BY id DESC LIMIT 1`, frameID).
		Scan(&row.ID, &row.FrameID, &row.Revision, &data)
	if errors.Is(err, sql.ErrNoRows) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read climate observation for frame %d: %w", frameID, err)
	}
	if err := json.Unmarshal([]byte(data), &row.Snapshot); err != nil {
		return nil, fmt.Errorf("decode climate observation for frame %d: %w", frameID, err)
	}
	return &row, nil
}

func (p *Project) FrameClimateObservations() ([]FrameClimateObservation, error) {
	rows, err := p.db.Query(`SELECT id, frame_id, revision, snapshot FROM frame_climate ORDER BY id`)
	if err != nil {
		return nil, fmt.Errorf("read frame climate observations: %w", err)
	}
	defer func() { _ = rows.Close() }()
	out := []FrameClimateObservation{}
	for rows.Next() {
		var row FrameClimateObservation
		var data string
		if err := rows.Scan(&row.ID, &row.FrameID, &row.Revision, &data); err != nil {
			return nil, fmt.Errorf("read frame climate observations: %w", err)
		}
		if err := json.Unmarshal([]byte(data), &row.Snapshot); err != nil {
			return nil, fmt.Errorf("decode frame climate observation %d: %w", row.ID, err)
		}
		out = append(out, row)
	}
	if err := rows.Err(); err != nil {
		return nil, fmt.Errorf("read frame climate observations: %w", err)
	}
	return out, nil
}

/*
FrameDraftFile holds the frame form as it was left, so that work in progress
survives the application closing. It is a scratch file, rewritten on every
change and never exported: it is not an answer, and nothing reads it but the
page that wrote it. Its shape is the page's form (FrameForm.tsx).
*/
const FrameDraftFile = "frame-draft.json"

// maxDraftBytes bounds the draft: the form is a few kilobytes of text.
const maxDraftBytes = 1 << 20

// FrameDraftText returns the saved form, or "" when there is none.
func (p *Project) FrameDraftText() (string, error) {
	b, err := os.ReadFile(filepath.Join(p.dir, FrameDraftFile))
	if errors.Is(err, fs.ErrNotExist) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("read the frame in progress: %w", err)
	}
	return string(b), nil
}

/*
WriteFrameDraft keeps the form as it is now. A place that points at a
reserved municipality, or that cannot be checked because refs is nil, is
taken out first, so the draft never holds one even for the moment before the
page clears it. The file is replaced through a rename, so a crash leaves the
previous draft whole.
*/
func (p *Project) WriteFrameDraft(text string, refs *videoframe.References) error {
	if len(text) > maxDraftBytes {
		return fmt.Errorf("the frame in progress has %d kB, past the limit of %d kB", len(text)>>10, maxDraftBytes>>10)
	}
	var form map[string]any
	if err := json.Unmarshal([]byte(text), &form); err != nil {
		return fmt.Errorf("keep the frame in progress: %w", err)
	}
	if refs == nil || draftTouchesReserve(form, refs) {
		if answer, ok := form["answer"].(map[string]any); ok {
			delete(answer, "place")
		}
		form["municipalities"] = []any{}
		form["kmText"], form["coordText"] = "", ""
	}
	b, err := json.Marshal(form)
	if err != nil {
		return fmt.Errorf("keep the frame in progress: %w", err)
	}
	tmp := filepath.Join(p.dir, FrameDraftFile+".tmp")
	if err := os.WriteFile(tmp, b, 0o644); err != nil {
		return fmt.Errorf("keep the frame in progress: %w", err)
	}
	if err := os.Rename(tmp, filepath.Join(p.dir, FrameDraftFile)); err != nil {
		return fmt.Errorf("keep the frame in progress: %w", err)
	}
	return nil
}

// draftTouchesReserve reads the place of a draft, with the municipalities
// the form lists beside it, and asks whether any of it is reserved.
func draftTouchesReserve(form map[string]any, refs *videoframe.References) bool {
	var place videoframe.Place
	if answer, ok := form["answer"].(map[string]any); ok {
		b, _ := json.Marshal(answer["place"])
		if json.Unmarshal(b, &place) != nil {
			return true
		}
	}
	if list, ok := form["municipalities"].([]any); ok {
		for _, m := range list {
			if mm, ok := m.(map[string]any); ok {
				if code, ok := mm["code"].(string); ok {
					place.Municipalities = append(place.Municipalities, code)
				}
			}
		}
	}
	return refs.TouchesReserve(place)
}
