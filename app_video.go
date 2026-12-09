package main

import (
	"bytes"
	"context"
	"encoding/base64"
	"errors"
	"fmt"
	"io/fs"
	"mime"
	"os"
	"path/filepath"
	"strings"
	"time"

	"github.com/wailsapp/wails/v2/pkg/runtime"

	"terra-ground-truth/internal/annotation"
	"terra-ground-truth/internal/climate"
	"terra-ground-truth/internal/exports"
	"terra-ground-truth/internal/municipality"
	"terra-ground-truth/internal/road"
	"terra-ground-truth/internal/videoframe"
)

// NewVideoProject is the new video-frame project form.
type NewVideoProject struct {
	Dir            string `json:"dir"`
	Name           string `json:"name"`
	RoadPath       string `json:"road_path"`
	ReservePath    string `json:"reserve_path"`
	BoundariesPath string `json:"boundaries_path"`
	ExportDir      string `json:"export_dir"`
}

// loadReferences reads the three reference files and checks that the
// boundary file covers the whole reserve.
func loadReferences(roadPath, reservePath, boundariesPath string) (*videoframe.References, error) {
	l, err := road.ReadLine(roadPath)
	if err != nil {
		return nil, err
	}
	r, err := municipality.ReadReserve(reservePath)
	if err != nil {
		return nil, err
	}
	b, err := municipality.ReadBoundaries(boundariesPath)
	if err != nil {
		return nil, err
	}
	refs := &videoframe.References{Boundaries: b, Reserve: r, Road: l}
	if err := refs.Check(); err != nil {
		return nil, err
	}
	return refs, nil
}

// CreateVideoProject makes a video-frame project in a folder and opens it.
// The reference files are read first, so a project is never made on files
// that cannot check a place.
func (a *App) CreateVideoProject(req NewVideoProject) (*ProjectState, error) {
	if strings.TrimSpace(req.Dir) == "" {
		return nil, errors.New("choose a folder for the project")
	}
	if strings.TrimSpace(req.Name) == "" {
		req.Name = filepath.Base(req.Dir)
	}
	refs, err := loadReferences(req.RoadPath, req.ReservePath, req.BoundariesPath)
	if err != nil {
		return nil, err
	}
	var vs annotation.VideoSettings
	for path, dst := range map[string]*annotation.Source{
		req.RoadPath: &vs.Road, req.ReservePath: &vs.Reserve, req.BoundariesPath: &vs.Boundaries,
	} {
		if *dst, err = annotation.HashFile(path); err != nil {
			return nil, err
		}
	}
	vs.ExportDir = strings.TrimSpace(req.ExportDir)
	p, err := annotation.CreateVideo(req.Dir, strings.TrimSpace(req.Name), "", vs)
	if err != nil {
		return nil, err
	}
	if err := a.attach(p); err != nil {
		_ = p.Close()
		return nil, err
	}
	a.mu.Lock()
	a.refs = refs
	a.mu.Unlock()
	id, _ := a.accountID()
	rememberProject(req.Dir, req.Name, id)
	return a.state()
}

/*
The places of the reference files inside a TERRA-unicef folder, and the folder
its sessions read video-frame exports from (ignored by its git).
*/
const (
	unicefRoad       = "results/layers/br230_map/path_vertices.csv"
	unicefReserveDir = "results/tables/data_use"
	unicefBoundaries = "data/raw/ibge/amazonia_legal_2024/Mun_Amazonia_Legal_2024_shp.zip"
	unicefExports    = "results/reading/video_frames"
)

// UnicefFiles are the reference files found in a TERRA-unicef folder.
type UnicefFiles struct {
	RoadPath       string `json:"road_path"`
	ReservePath    string `json:"reserve_path"`
	BoundariesPath string `json:"boundaries_path"`
	ExportDir      string `json:"export_dir"`
}

/*
FindUnicefFiles looks for the three reference files where TERRA-unicef keeps
them. The reserve list is taken only when one reserve_*.csv exists: with
several, which one holds is the researcher's to say, so it is left to choose.
*/
func (a *App) FindUnicefFiles(dir string) (*UnicefFiles, error) {
	exists := func(rel string) (string, error) {
		path := filepath.Join(dir, filepath.FromSlash(rel))
		if _, err := os.Stat(path); err != nil {
			return "", fmt.Errorf("the folder is not TERRA-unicef, or lacks %s", rel)
		}
		return path, nil
	}
	out := &UnicefFiles{ExportDir: filepath.Join(dir, filepath.FromSlash(unicefExports))}
	var err error
	if out.RoadPath, err = exists(unicefRoad); err != nil {
		return nil, err
	}
	if out.BoundariesPath, err = exists(unicefBoundaries); err != nil {
		return nil, err
	}
	lists, _ := filepath.Glob(filepath.Join(dir, filepath.FromSlash(unicefReserveDir), "reserve_*.csv"))
	switch len(lists) {
	case 0:
		return nil, fmt.Errorf("the folder has no reserve list in %s", unicefReserveDir)
	case 1:
		out.ReservePath = lists[0]
	}
	return out, nil
}

// PickReferenceFile asks for one of the reference files of a video-frame
// project. It returns "" when cancelled.
func (a *App) PickReferenceFile(which string) (string, error) {
	opts := runtime.OpenDialogOptions{}
	switch which {
	case annotation.ReferenceRoad:
		opts.Title = "Choose the road line (path_vertices.csv: lon, lat, km)"
		opts.Filters = []runtime.FileFilter{{DisplayName: "CSV (*.csv)", Pattern: "*.csv"}}
	case annotation.ReferenceReserve:
		opts.Title = "Choose the reserve list (a CSV with municipality_code)"
		opts.Filters = []runtime.FileFilter{{DisplayName: "CSV (*.csv)", Pattern: "*.csv"}}
	case annotation.ReferenceBoundaries:
		opts.Title = "Choose IBGE's municipal boundaries (a zipped shapefile)"
		opts.Filters = []runtime.FileFilter{{DisplayName: "Zipped shapefile (*.zip)", Pattern: "*.zip"}}
	default:
		return "", fmt.Errorf("%q is not one of the reference files", which)
	}
	return runtime.OpenFileDialog(a.ctx, opts)
}

// videoProject returns the open project when it is a video-frame project.
func (a *App) videoProject() (*annotation.Project, error) {
	p, _, err := a.open()
	if err != nil {
		return nil, err
	}
	kind, err := p.Kind()
	if err != nil {
		return nil, err
	}
	if kind != annotation.KindVideoFrames {
		return nil, errors.New("the open project is not a project of video frames")
	}
	return p, nil
}

/*
references returns the reference files of the open video-frame project,
reading them the first time. A file whose hash is not the one recorded is
not read: a place checked against another reserve list could let a reserved
municipality through.
*/
func (a *App) references() (*annotation.Project, *videoframe.References, error) {
	p, err := a.videoProject()
	if err != nil {
		return nil, nil, err
	}
	a.mu.Lock()
	refs := a.refs
	a.mu.Unlock()
	if refs != nil {
		return p, refs, nil
	}
	info, err := p.Info()
	if err != nil {
		return nil, nil, err
	}
	v := info.Video
	for _, r := range []struct {
		what string
		ref  annotation.Reference
	}{{"road line", v.Road}, {"reserve list", v.Reserve}, {"boundary file", v.Boundaries}} {
		switch r.ref.Status {
		case annotation.SourceMissing:
			return nil, nil, fmt.Errorf("the %s is not at %s; relink it in the project's files before saving frames", r.what, r.ref.Path)
		case annotation.SourceChanged:
			return nil, nil, fmt.Errorf("the %s at %s is not the file the project was made with (its SHA-256 changed); relink it in the project's files before saving frames", r.what, r.ref.Path)
		}
	}
	refs, err = loadReferences(v.Road.Path, v.Reserve.Path, v.Boundaries.Path)
	if err != nil {
		return nil, nil, err
	}
	a.mu.Lock()
	a.refs = refs
	a.mu.Unlock()
	return p, refs, nil
}

// RelinkReference points the project at a reference file in a new place. A
// file with a different hash is accepted only when acceptChanged is true.
func (a *App) RelinkReference(which, path string, acceptChanged bool) (*ProjectState, error) {
	p, err := a.videoProject()
	if err != nil {
		return nil, err
	}
	if err := p.RelinkReference(which, path, acceptChanged); err != nil {
		return nil, err
	}
	a.mu.Lock()
	a.refs = nil
	a.mu.Unlock()
	if _, _, err := a.references(); err != nil {
		return nil, err
	}
	return a.state()
}

// SetVideoExportDir records the folder exports of video frames go under.
func (a *App) SetVideoExportDir(dir string) (*ProjectState, error) {
	p, err := a.videoProject()
	if err != nil {
		return nil, err
	}
	if err := p.SetVideoExportDir(dir); err != nil {
		return nil, err
	}
	return a.state()
}

// SetVideoKmZero records the road km of local km 0, the calibration that
// turns the km a video gives into a point on the road line.
func (a *App) SetVideoKmZero(kmZero float64) (*ProjectState, error) {
	p, err := a.videoProject()
	if err != nil {
		return nil, err
	}
	if err := p.SetVideoKmZero(kmZero); err != nil {
		return nil, err
	}
	return a.state()
}

// VideoLists returns the closed lists of the frame form.
func (a *App) VideoLists() videoframe.Lists { return videoframe.AllLists() }

// VideoPlatform guesses a video's platform from its address.
func (a *App) VideoPlatform(url string) string { return videoframe.PlatformOf(url) }

// MunicipalitySearch is the answer to a typed municipality name or code:
// the open municipalities that match, and whether the text names a reserved
// one, which is never listed or named.
type MunicipalitySearch struct {
	Matches  []municipality.Municipality `json:"matches"`
	Reserved bool                        `json:"reserved"`
}

// SearchMunicipalities lists up to 30 open municipalities whose folded name
// contains the query, or whose code starts with it.
func (a *App) SearchMunicipalities(query string) (*MunicipalitySearch, error) {
	_, refs, err := a.references()
	if err != nil {
		return nil, err
	}
	q := municipality.Fold(query)
	out := &MunicipalitySearch{Matches: []municipality.Municipality{}}
	if q == "" {
		return out, nil
	}
	out.Reserved = refs.Reserve.NamesReserved(query) || refs.Reserve.Holds(strings.TrimSpace(query))
	for _, m := range refs.Boundaries.All() {
		if refs.Reserve.Holds(m.Code) {
			continue
		}
		if strings.Contains(municipality.Fold(m.Name), q) || strings.HasPrefix(m.Code, q) {
			out.Matches = append(out.Matches, m)
			if len(out.Matches) == 30 {
				break
			}
		}
	}
	return out, nil
}

// CheckFrame tells the form what a save would store about the place and the
// test period, or why the place is refused.
func (a *App) CheckFrame(d annotation.FrameDraft) (*annotation.FrameCheck, error) {
	p, refs, err := a.references()
	if err != nil {
		return nil, err
	}
	c := p.CheckFrame(d, refs)
	return &c, nil
}

// SaveFrame stores a new frame or a new revision of a saved one.
func (a *App) SaveFrame(d annotation.FrameDraft) (*annotation.Frame, error) {
	p, refs, err := a.references()
	if err != nil {
		return nil, err
	}
	if d.Account, d.Annotator, err = a.saveIdentity(); err != nil {
		return nil, err
	}
	return p.SaveFrame(d, refs)
}

// VideoRecords is everything the video page lists.
type VideoRecords struct {
	Videos []annotation.VideoRow `json:"videos"`
	Sites  []annotation.Site     `json:"sites"`
	Frames []annotation.Frame    `json:"frames"`
}

// VideoRecords returns the saved videos, sites and frames.
func (a *App) VideoRecords() (*VideoRecords, error) {
	p, err := a.videoProject()
	if err != nil {
		return nil, err
	}
	out := &VideoRecords{}
	if out.Videos, err = p.Videos(); err != nil {
		return nil, err
	}
	if out.Sites, err = p.Sites(); err != nil {
		return nil, err
	}
	if out.Frames, err = p.Frames(); err != nil {
		return nil, err
	}
	return out, nil
}

// FrameHistory lists the revisions of one frame.
func (a *App) FrameHistory(id int64) ([]annotation.FrameRevision, error) {
	p, err := a.videoProject()
	if err != nil {
		return nil, err
	}
	return p.FrameHistory(id)
}

// FrameClimate returns the latest climate observation, including its source revision.
func (a *App) FrameClimate(id int64) (*annotation.FrameClimateObservation, error) {
	p, err := a.videoProject()
	if err != nil {
		return nil, err
	}
	if _, err := p.Frame(id); err != nil {
		return nil, err
	}
	return p.LatestFrameClimate(id)
}

// EnrichFrameClimate retrieves external climate data for the current saved
// revision and appends the result without changing the frame's annotation.
func (a *App) EnrichFrameClimate(id int64) (*annotation.FrameClimateObservation, error) {
	p, err := a.videoProject()
	if err != nil {
		return nil, err
	}
	frame, err := p.Frame(id)
	if err != nil {
		return nil, err
	}
	token, err := a.earthdataToken()
	if err != nil {
		return nil, err
	}
	ctx := a.ctx
	if ctx == nil {
		ctx = context.Background()
	}
	ctx, cancel := context.WithTimeout(ctx, 150*time.Second)
	defer cancel()
	_, refs, err := a.references()
	if err != nil {
		return nil, err
	}
	vs, err := p.VideoSettings()
	if err != nil {
		return nil, err
	}
	request := climate.Request{
		FrameID: frame.ID, Revision: frame.Revision,
		RecordedDate: frame.Answer.RecordedDate, RecordedTime: frame.Answer.RecordedTime,
		DateSource: frame.Answer.DateSource,
	}
	// The point is the frame's, resolved from its place: coordinates when the
	// place has them, or the km the video gives through the local calibration.
	lat, lon, source, ok := refs.Point(frame.Answer.Place, vs.CalibrationKmZero())
	if ok {
		request.Latitude, request.Longitude, request.PointSource = &lat, &lon, source
	}
	if source == "km_from_altamira" {
		zero, uncertainty := vs.CalibrationKmZero(), 1.0
		request.KmStated = frame.Answer.Place.Km
		request.KmReference = frame.Answer.Place.KmReference
		request.KmZero, request.PointUncertaintyKm = &zero, &uncertainty
	} else if ok {
		exact := 0.0
		request.PointUncertaintyKm = &exact
	}
	snapshot := climate.NewProvider().Enrich(ctx, request, token)
	return p.AddFrameClimate(snapshot)
}

// PickFrameImage asks for the blurred image of a frame. It returns "" when
// cancelled. The file is not copied until the frame is saved.
func (a *App) PickFrameImage() (string, error) {
	return runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Choose the frame, with faces and plates already blurred",
		Filters: []runtime.FileFilter{{
			DisplayName: "Images (*.png, *.jpg, *.jpeg, *.webp, *.gif)",
			Pattern:     "*.png;*.jpg;*.jpeg;*.webp;*.gif",
		}},
	})
}

/*
PreviewImage returns an image file outside the project as a data URL, so the
annotator can see that faces and plates are blurred before the frame is
saved: once saved, a frame's image is never overwritten or deleted.
*/
func (a *App) PreviewImage(path string) (string, error) {
	st, err := os.Stat(path)
	if err != nil {
		return "", fmt.Errorf("preview the image: %w", err)
	}
	if st.Size() > annotation.MaxImageBytes {
		return "", fmt.Errorf("the image has %d MB; the limit is %d MB", st.Size()>>20, annotation.MaxImageBytes>>20)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		return "", fmt.Errorf("preview the image: %w", err)
	}
	kind := mime.TypeByExtension(strings.ToLower(filepath.Ext(path)))
	if !strings.HasPrefix(kind, "image/") {
		return "", errors.New("the file is not a PNG, JPEG, GIF or WebP image")
	}
	return "data:" + kind + ";base64," + base64.StdEncoding.EncodeToString(data), nil
}

// FileHash is the SHA-256 and size of a saved copy of a video or its page.
type FileHash struct {
	Name   string `json:"name"`
	SHA256 string `json:"sha256"`
	Bytes  int64  `json:"bytes"`
}

// HashVideoFile asks for a saved copy of a video or its page and returns
// its hash; the file itself is not kept. It returns nil when cancelled.
func (a *App) HashVideoFile() (*FileHash, error) {
	path, err := runtime.OpenFileDialog(a.ctx, runtime.OpenDialogOptions{
		Title: "Choose the saved copy of the video or of its page",
	})
	if err != nil || path == "" {
		return nil, err
	}
	s, err := annotation.HashFile(path)
	if err != nil {
		return nil, err
	}
	return &FileHash{Name: filepath.Base(path), SHA256: s.SHA256, Bytes: s.Bytes}, nil
}

// ExportVideoFrames writes the frames into a new folder under the project's
// export folder and shows it in the Finder.
func (a *App) ExportVideoFrames() (*exports.VideoResult, error) {
	p, err := a.videoProject()
	if err != nil {
		return nil, err
	}
	vs, err := p.VideoSettings()
	if err != nil {
		return nil, err
	}
	if strings.TrimSpace(vs.ExportDir) == "" {
		return nil, errors.New("choose the folder exports go under first")
	}
	res, err := exports.WriteVideoFrames(p, vs.ExportDir)
	if err != nil {
		return nil, err
	}
	_ = reveal(a.ctx, res.Dir)
	return res, nil
}

// FrameDraft returns the frame form as it was left, or "" when there is none.
func (a *App) FrameDraft() (string, error) {
	p, err := a.videoProject()
	if err != nil {
		return "", err
	}
	return p.FrameDraftText()
}

// KeepFrameDraft keeps the frame form as it is now. When the reference
// files cannot be read, the place is left out, since it cannot be checked.
func (a *App) KeepFrameDraft(text string) error {
	p, refs, err := a.references()
	if err != nil {
		if p, err = a.videoProject(); err != nil {
			return err
		}
		refs = nil
	}
	return p.WriteFrameDraft(text, refs)
}

/*
SaveBlurredImage keeps a frame the page has blurred, sent as a PNG data URL,
in the application's cache folder, and returns its path for the form to take
as the frame's image. It is not the project's yet: SaveFrame copies it in
when the frame is saved, so only the blurred picture ever enters the project.
Each file gets a name never used before.
*/
func (a *App) SaveBlurredImage(dataURL string) (string, error) {
	const prefix = "data:image/png;base64,"
	if !strings.HasPrefix(dataURL, prefix) {
		return "", errors.New("the blurred frame did not arrive as a PNG")
	}
	data, err := base64.StdEncoding.DecodeString(dataURL[len(prefix):])
	if err != nil {
		return "", fmt.Errorf("read the blurred frame: %w", err)
	}
	if len(data) > annotation.MaxImageBytes {
		return "", fmt.Errorf("the blurred frame has %d MB; the limit is %d MB", len(data)>>20, annotation.MaxImageBytes>>20)
	}
	if !bytes.HasPrefix(data, []byte("\x89PNG\r\n\x1a\n")) {
		return "", errors.New("the blurred frame is not a PNG image")
	}
	cache, err := os.UserCacheDir()
	if err != nil {
		return "", fmt.Errorf("keep the blurred frame: %w", err)
	}
	dir := filepath.Join(cache, appFolder, "blurred-frames")
	if err := os.MkdirAll(dir, 0o755); err != nil {
		return "", fmt.Errorf("keep the blurred frame: %w", err)
	}
	stem := "frame-" + time.Now().UTC().Format("20060102T150405.000Z")
	for n := 1; n <= 100; n++ {
		name := stem + ".png"
		if n > 1 {
			name = fmt.Sprintf("%s-%d.png", stem, n)
		}
		path := filepath.Join(dir, name)
		f, err := os.OpenFile(path, os.O_WRONLY|os.O_CREATE|os.O_EXCL, 0o644)
		if errors.Is(err, fs.ErrExist) {
			continue
		}
		if err != nil {
			return "", fmt.Errorf("keep the blurred frame: %w", err)
		}
		if _, err := f.Write(data); err != nil {
			_ = f.Close()
			_ = os.Remove(path)
			return "", fmt.Errorf("keep the blurred frame: %w", err)
		}
		if err := f.Close(); err != nil {
			return "", fmt.Errorf("keep the blurred frame: %w", err)
		}
		return path, nil
	}
	return "", errors.New("keep the blurred frame: 100 frames already have this millisecond's name")
}
