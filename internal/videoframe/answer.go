/*
Package videoframe holds the rules of a video-frame record: the closed lists
its answers are chosen from, what a complete answer is, where a place may be,
and whether a frame falls in the years held out for the test.

A frame records a moment someone chose to film. It is not a measurement of
the road, and a day without a video is unknown, not a day without trouble.
Nothing here compares a frame with a model.
*/
package videoframe

import (
	"errors"
	"fmt"
	"math"
	"regexp"
	"slices"
	"strings"
	"time"
)

// Option is one entry of a closed list.
type Option struct {
	ID    string `json:"id"`
	Label string `json:"label"`
}

// CannotTell is the answer for a question the frame does not show.
const CannotTell = "cannot_tell"

// Unknown is a date, a time or a date's source that the video does not give.
const Unknown = "unknown"

// The closed lists of the frame form. Their ids are written into the
// project and the exports, so an id is never changed once used.
var (
	Platforms = []Option{
		{"youtube", "YouTube"}, {"instagram", "Instagram"}, {"tiktok", "TikTok"},
		{"facebook", "Facebook"}, {"kwai", "Kwai"}, {"other", "Other"},
	}
	DateSources = []Option{
		{"stated_in_video", "Stated in the video"}, {"title", "Title"},
		{"description", "Description"}, {"publication_date", "Publication date only"},
		{Unknown, "Unknown"},
	}
	Precisions = []Option{
		{PrecisionExactKm, "Exact km (\u00b11 km)"},
		{PrecisionStretch, "Stretch between two named places"},
		{PrecisionMunicipality, "Municipality only"},
		{PrecisionUnknown, "Unknown"},
	}
	KmReferences = []Option{
		{"from_altamira", "Counted from Altamira"},
		{"snv_marker", "SNV km marker"},
		{"other", "Other or not said"},
	}
	Mechanisms = []Option{
		{"mud", "Mud (wheels sink)"}, {"slippery", "Slippery surface (wheels slip, no sinking)"},
		{"dust", "Dust or loose layer"}, {"water_over_road", "Water over the road"},
		{"bridge_or_culvert", "Bridge or culvert"}, {"crater", "Crater"},
		{"other", "Other"}, {CannotTell, "Cannot tell"},
	}
	Surfaces = []Option{
		{"dry", "Dry"}, {"wet", "Wet"}, {"raining", "Raining now"}, {CannotTell, "Cannot tell"},
	}
	StandingWater = []Option{
		{"yes", "Yes"}, {"no", "No"}, {CannotTell, "Cannot tell"},
	}
	RutDepths = []Option{
		{"none", "None"}, {"up_to_quarter", "Up to a quarter of the wheel"},
		{"quarter_to_half", "A quarter to half"}, {"above_half", "Above half"},
		{CannotTell, "Cannot tell"},
	}
	Vehicles = []Option{
		{"motorcycle", "Motorcycle"}, {"car", "Car"}, {"pickup_4x4", "4x4 pickup"},
		{"pickup_4x2", "4x2 pickup"}, {"bus", "Bus"}, {"school_bus", "School bus"},
		{"truck_empty", "Empty truck"}, {"truck_loaded", "Loaded truck"},
		{"tractor", "Tractor"}, {"atv", "All-terrain vehicle (ATV)"},
		{CannotTell, "Cannot tell"},
	}
	// Difficulty grades how a vehicle passing got through, from what the
	// frame shows of it.
	Difficulty = []Option{
		{"normal", "Normal"},
		{"slow", "Slow, no slipping"},
		{"slipping", "Slipping or swerving, gets through alone"},
		{"with_help", "Only with help"},
		{CannotTell, "Cannot tell"},
	}
	Interventions = []Option{
		{"none", "None"}, {"towed_by_vehicle", "Towed by a vehicle"},
		{"towed_by_tractor", "Towed by a tractor"}, {"machine_grading", "Machine grading"},
		{"gravel_added", "Gravel added"}, {"people_pushing", "People pushing"},
		{CannotTell, "Cannot tell"},
	}
)

// Lists are the closed lists, as the form reads them.
type Lists struct {
	Platforms     []Option `json:"platforms"`
	DateSources   []Option `json:"date_sources"`
	Precisions    []Option `json:"precisions"`
	KmReferences  []Option `json:"km_references"`
	Mechanisms    []Option `json:"mechanisms"`
	Surfaces      []Option `json:"surfaces"`
	StandingWater []Option `json:"standing_water"`
	RutDepths     []Option `json:"rut_depths"`
	Vehicles      []Option `json:"vehicles"`
	Interventions []Option `json:"interventions"`
	Difficulty    []Option `json:"difficulty"`
}

// AllLists returns every closed list.
func AllLists() Lists {
	return Lists{Platforms, DateSources, Precisions, KmReferences, Mechanisms, Surfaces,
		StandingWater, RutDepths, Vehicles, Interventions, Difficulty}
}

func has(list []Option, id string) bool {
	return slices.ContainsFunc(list, func(o Option) bool { return o.ID == id })
}

// The precision classes of a place.
const (
	PrecisionExactKm      = "exact_km"
	PrecisionStretch      = "stretch"
	PrecisionMunicipality = "municipality"
	PrecisionUnknown      = "unknown"
)

// Place is where a frame was filmed, as the annotator gives it.
type Place struct {
	Precision string `json:"precision"`
	// Km is the km the video gives, in the reference KmReference names;
	// it is not the road km of TERRA-unicef's line. An exact place uses it
	// to find a point through the project's local-km calibration; a stretch
	// keeps it as context and is not turned into a point by it.
	Km          *float64 `json:"km"`
	KmReference string   `json:"km_reference"`
	// StretchFrom and StretchTo name the two places a stretch lies between.
	// They also give the direction of an exact place, "Medicilândia sentido
	// Uruará", where the km locates the point.
	StretchFrom string `json:"stretch_from"`
	StretchTo   string `json:"stretch_to"`
	// Lon and Lat are given only for an exact place.
	Lon *float64 `json:"lon"`
	Lat *float64 `json:"lat"`
	// Municipalities are the IBGE codes of the municipalities the place is
	// in: one, or those a stretch crosses.
	Municipalities []string `json:"municipalities"`
}

// VehicleCount is a kind of vehicle seen, with how many when counted.
//
// A vehicle stuck carries Count. A vehicle passing carries Difficulty
// instead: how many of the kind passed at each grade, since two cars may pass
// one mud trap differently.
type VehicleCount struct {
	Kind       string       `json:"kind"`
	Count      *int         `json:"count"`
	Difficulty []GradeCount `json:"difficulty,omitempty"`
}

// GradeCount is a grade of difficulty with how many passed at it, when
// counted.
type GradeCount struct {
	Grade string `json:"grade"`
	Count *int   `json:"count"`
}

// AnnotationFormatVersion adds links from stuck vehicles to the vehicle that
// pulled them.
const AnnotationFormatVersion = 3

// AnnotationSet is the segmentation of a frame, saved with each answer revision.
type AnnotationSet struct {
	Version   int                  `json:"version"`
	Instances []AnnotationInstance `json:"instances"`
}

// AnnotationInstance is one labeled region in the frame's image pixels.
type AnnotationInstance struct {
	ID                int             `json:"id"`
	ClassKey          string          `json:"classKey"`
	VehicleStatus     string          `json:"vehicleStatus,omitempty"`
	Difficulty        string          `json:"difficulty,omitempty"`
	Interventions     []string        `json:"interventions,omitempty"`
	RecoveryVehicleID *int            `json:"recoveryVehicleId,omitempty"`
	Shape             AnnotationShape `json:"shape"`
}

// AnnotationShape carries the fields used by its kind. Unused numeric fields
// remain zero so coordinates at the image origin are not omitted from JSON.
type AnnotationShape struct {
	Kind    string             `json:"kind"`
	Points  []AnnotationPoint  `json:"points,omitempty"`
	X       float64            `json:"x"`
	Y       float64            `json:"y"`
	Width   float64            `json:"width"`
	Height  float64            `json:"height"`
	Strokes []AnnotationStroke `json:"strokes,omitempty"`
}

// AnnotationPoint is a point in the frame's image pixels.
type AnnotationPoint struct {
	X float64 `json:"x"`
	Y float64 `json:"y"`
}

// AnnotationStroke is one brush or eraser path in image pixels.
type AnnotationStroke struct {
	Points []AnnotationPoint `json:"points"`
	Radius float64           `json:"radius"`
	Erase  bool              `json:"erase"`
}

// Answer is what the annotator records about one frame.
type Answer struct {
	// RecordedDate is YYYY-MM-DD or Unknown; RecordedTime is HH:MM or Unknown.
	RecordedDate    string         `json:"recorded_date"`
	RecordedTime    string         `json:"recorded_time"`
	DateSource      string         `json:"date_source"`
	Place           Place          `json:"place"`
	Mechanism       string         `json:"mechanism"`
	Surface         string         `json:"surface"`
	StandingWater   string         `json:"standing_water"`
	RutDepth        string         `json:"rut_depth"`
	VehiclesStuck   []VehicleCount `json:"vehicles_stuck"`
	VehiclesPassing []VehicleCount `json:"vehicles_passing"`
	// Interventions is the exportable union of recovery methods. In the current
	// annotation format it is derived from each stuck vehicle's selected methods.
	Interventions []string `json:"interventions"`
	// NotVisible says what the frame does not show, such as the whole
	// width of the road.
	NotVisible string `json:"not_visible"`
	// Observations are what the annotator reports around the frame in
	// their own words: a fall, how the stretch looks or is described in the
	// video. Free text is never counted; no names of people, and speech is
	// told, not transcribed.
	Observations string         `json:"observations"`
	Annotations  *AnnotationSet `json:"annotations,omitempty"`
}

var clock = regexp.MustCompile(`^([01]\d|2[0-3]):[0-5]\d$`)

// CheckDate accepts a YYYY-MM-DD date that exists, or Unknown.
func CheckDate(what, d string) error {
	if d == Unknown {
		return nil
	}
	if _, err := time.Parse("2006-01-02", d); err != nil {
		return fmt.Errorf("the %s %q is not a date written as YYYY-MM-DD, or unknown", what, d)
	}
	return nil
}

func choose(what string, list []Option, id string) error {
	if id == "" {
		return fmt.Errorf("choose the %s", what)
	}
	if !has(list, id) {
		return fmt.Errorf("%q is not one of the answers for the %s", id, what)
	}
	return nil
}

// Normalize trims the free text of an answer and sorts its vehicle lists in
// the order of the closed list, so the same answer is stored the same way.
func (a *Answer) Normalize() {
	a.RecordedDate = strings.TrimSpace(a.RecordedDate)
	a.RecordedTime = strings.TrimSpace(a.RecordedTime)
	a.NotVisible = strings.TrimSpace(a.NotVisible)
	a.Observations = strings.TrimSpace(a.Observations)
	a.Place.StretchFrom = strings.TrimSpace(a.Place.StretchFrom)
	a.Place.StretchTo = strings.TrimSpace(a.Place.StretchTo)
	for i := range a.Place.Municipalities {
		a.Place.Municipalities[i] = strings.TrimSpace(a.Place.Municipalities[i])
	}
	a.normalizeVehicleAssessments()
	order := func(v []VehicleCount) []VehicleCount {
		out := []VehicleCount{}
		for _, o := range Vehicles {
			for _, c := range v {
				if c.Kind == o.ID {
					c.Difficulty = orderGrades(c.Difficulty)
					out = append(out, c)
					break
				}
			}
		}
		return out
	}
	a.VehiclesStuck, a.VehiclesPassing = order(a.VehiclesStuck), order(a.VehiclesPassing)
	interventions := []string{}
	for _, o := range Interventions {
		if slices.Contains(a.Interventions, o.ID) {
			interventions = append(interventions, o.ID)
		}
	}
	// An id not in the list is kept, after the others, for Check to refuse.
	for _, id := range a.Interventions {
		if !has(Interventions, id) {
			interventions = append(interventions, id)
		}
	}
	a.Interventions = interventions
}

var vehicleClassKinds = map[string]string{
	"motorcycle":   "motorcycle",
	"car":          "car",
	"pickup_4x4":   "pickup_4x4",
	"pickup_4x2":   "pickup_4x2",
	"bus":          "bus",
	"school_bus":   "school_bus",
	"loaded_truck": "truck_loaded",
	"tractor":      "tractor",
	"atv":          "atv",
}

func (a *Answer) normalizeVehicleAssessments() {
	if a.Annotations == nil || a.Annotations.Version != AnnotationFormatVersion {
		return
	}
	stuck := make(map[string]int)
	passing := make(map[string]map[string]int)
	interventions := make(map[string]bool)
	classes := make(map[int]string, len(a.Annotations.Instances))
	for _, instance := range a.Annotations.Instances {
		classes[instance.ID] = instance.ClassKey
	}
	for _, instance := range a.Annotations.Instances {
		kind, vehicle := vehicleClassKinds[instance.ClassKey]
		if !vehicle {
			continue
		}
		switch instance.VehicleStatus {
		case "stuck":
			stuck[kind]++
			if instance.RecoveryVehicleID != nil {
				if sourceClass, ok := classes[*instance.RecoveryVehicleID]; ok {
					if sourceClass == "tractor" {
						interventions["towed_by_tractor"] = true
					} else {
						interventions["towed_by_vehicle"] = true
					}
				}
			}
			for _, intervention := range instance.Interventions {
				interventions[intervention] = true
			}
		case "passing":
			if passing[kind] == nil {
				passing[kind] = make(map[string]int)
			}
			passing[kind][instance.Difficulty]++
		}
	}
	a.VehiclesStuck = []VehicleCount{}
	a.VehiclesPassing = []VehicleCount{}
	a.Interventions = []string{}
	for _, option := range Vehicles {
		if option.ID == CannotTell {
			continue
		}
		if count := stuck[option.ID]; count > 0 {
			n := count
			a.VehiclesStuck = append(a.VehiclesStuck, VehicleCount{
				Kind: option.ID, Count: &n,
			})
		}
		grades := []GradeCount{}
		for _, grade := range Difficulty {
			if count := passing[option.ID][grade.ID]; count > 0 {
				n := count
				grades = append(grades, GradeCount{Grade: grade.ID, Count: &n})
			}
		}
		if len(grades) > 0 {
			a.VehiclesPassing = append(a.VehiclesPassing, VehicleCount{
				Kind: option.ID, Difficulty: grades,
			})
		}
	}
	for _, option := range Interventions {
		if interventions[option.ID] {
			a.Interventions = append(a.Interventions, option.ID)
		}
	}
}

// orderGrades puts grades in the order of the list; a grade not in it is
// kept after the others, for Check to refuse.
func orderGrades(g []GradeCount) []GradeCount {
	if len(g) == 0 {
		return nil
	}
	out := []GradeCount{}
	for _, o := range Difficulty {
		for _, x := range g {
			if x.Grade == o.ID {
				out = append(out, x)
			}
		}
	}
	for _, x := range g {
		if !has(Difficulty, x.Grade) {
			out = append(out, x)
		}
	}
	return out
}

// MaxObservations bounds the observations of a frame: a few paragraphs,
// enough for what a video reports, and a guard against a paste by mistake.
const MaxObservations = 4000

// Check reports the first thing that keeps an answer from being saved. It
// does not look the place up; Resolve does.
func (a Answer) Check() error {
	if n := len([]rune(a.Observations)); n > MaxObservations {
		return fmt.Errorf("the observations have %d characters; the limit is %d", n, MaxObservations)
	}
	if err := a.Annotations.Check(); err != nil {
		return err
	}
	if err := CheckDate("recording date", a.RecordedDate); err != nil {
		return err
	}
	if a.RecordedTime != Unknown && !clock.MatchString(a.RecordedTime) {
		return fmt.Errorf("the recording time %q is not a time written as HH:MM, or unknown", a.RecordedTime)
	}
	if err := choose("way the date is known", DateSources, a.DateSource); err != nil {
		return err
	}
	if err := a.Place.Check(); err != nil {
		return err
	}
	for _, c := range []struct {
		what string
		list []Option
		id   string
	}{
		{"mechanism", Mechanisms, a.Mechanism},
		{"surface", Surfaces, a.Surface},
		{"water standing in ruts", StandingWater, a.StandingWater},
		{"rut depth", RutDepths, a.RutDepth},
	} {
		if err := choose(c.what, c.list, c.id); err != nil {
			return err
		}
	}
	if err := checkVehicles("vehicles stuck", a.VehiclesStuck, false); err != nil {
		return err
	}
	if err := checkVehicles("vehicles passing", a.VehiclesPassing, true); err != nil {
		return err
	}
	if a.Annotations != nil && a.Annotations.Version == AnnotationFormatVersion {
		return checkInterventionIDs(a.Interventions)
	}
	if len(a.Interventions) == 0 {
		if len(a.VehiclesStuck) > 0 {
			return checkInterventions(a.Interventions)
		}
		return nil
	}
	return checkInterventions(a.Interventions)
}

func (s *AnnotationSet) Check() error {
	if s == nil {
		return nil
	}
	if s.Version != 1 && s.Version != 2 && s.Version != AnnotationFormatVersion {
		return fmt.Errorf("the annotation format version %d is not supported", s.Version)
	}
	seen := make(map[int]struct{}, len(s.Instances))
	for _, instance := range s.Instances {
		if instance.ID <= 0 {
			return errors.New("an annotation id must be greater than zero")
		}
		if _, ok := seen[instance.ID]; ok {
			return fmt.Errorf("annotation id %d is repeated", instance.ID)
		}
		seen[instance.ID] = struct{}{}
		if strings.TrimSpace(instance.ClassKey) == "" {
			return fmt.Errorf("annotation %d has no class", instance.ID)
		}
		if err := instance.checkVehicleAssessment(s.Version); err != nil {
			return err
		}
		if err := instance.Shape.check(instance.ID); err != nil {
			return err
		}
	}
	if s.Version >= AnnotationFormatVersion {
		for _, instance := range s.Instances {
			if instance.RecoveryVehicleID == nil {
				continue
			}
			sourceID := *instance.RecoveryVehicleID
			source, ok := findAnnotationInstance(s.Instances, sourceID)
			if !ok {
				return fmt.Errorf("annotation %d refers to missing recovery vehicle %d", instance.ID, sourceID)
			}
			if sourceID == instance.ID {
				return fmt.Errorf("annotation %d cannot recover itself", instance.ID)
			}
			if _, vehicle := vehicleClassKinds[source.ClassKey]; !vehicle {
				return fmt.Errorf("annotation %d refers to recovery annotation %d, which is not a vehicle", instance.ID, sourceID)
			}
			if !towAllowed(source.ClassKey, instance.ClassKey) {
				return fmt.Errorf("an ATV cannot pull a loaded truck (annotations %d and %d)", sourceID, instance.ID)
			}
		}
	}
	return nil
}

func findAnnotationInstance(instances []AnnotationInstance, id int) (AnnotationInstance, bool) {
	for _, instance := range instances {
		if instance.ID == id {
			return instance, true
		}
	}
	return AnnotationInstance{}, false
}

func towAllowed(sourceClass, targetClass string) bool {
	return sourceClass != "atv" || targetClass != "loaded_truck"
}

func (i AnnotationInstance) checkVehicleAssessment(version int) error {
	kind, vehicle := vehicleClassKinds[i.ClassKey]
	hasAssessment := i.VehicleStatus != "" || i.Difficulty != "" || len(i.Interventions) > 0 ||
		i.RecoveryVehicleID != nil
	if !vehicle {
		if hasAssessment {
			return fmt.Errorf("annotation %d is not a vehicle and cannot have a vehicle assessment", i.ID)
		}
		return nil
	}
	if version < AnnotationFormatVersion && i.RecoveryVehicleID != nil {
		return fmt.Errorf("annotation %d has a recovery vehicle in annotation format %d", i.ID, version)
	}
	if version == 1 {
		if hasAssessment {
			return fmt.Errorf("annotation %d has a vehicle assessment in annotation format 1", i.ID)
		}
		return nil
	}
	if i.VehicleStatus == "" {
		return fmt.Errorf("annotation %d (%s) needs an outcome: stuck or passing", i.ID, kind)
	}
	switch i.VehicleStatus {
	case "stuck":
		if i.Difficulty != "" {
			return fmt.Errorf("annotation %d: a stuck vehicle takes no difficulty grade", i.ID)
		}
		if i.RecoveryVehicleID != nil {
			for _, intervention := range i.Interventions {
				if intervention == "none" || intervention == CannotTell ||
					intervention == "towed_by_vehicle" || intervention == "towed_by_tractor" {
					return fmt.Errorf("annotation %d: a linked recovery vehicle replaces a standalone towing intervention and cannot be combined with %q", i.ID, intervention)
				}
			}
			if len(i.Interventions) == 0 {
				return nil
			}
			return checkInterventions(i.Interventions)
		}
		return checkInterventions(i.Interventions)
	case "passing":
		if len(i.Interventions) > 0 || i.RecoveryVehicleID != nil {
			return fmt.Errorf("annotation %d: a passing vehicle takes no intervention", i.ID)
		}
		if !has(Difficulty, i.Difficulty) {
			return fmt.Errorf("annotation %d: choose how the vehicle got through", i.ID)
		}
		return nil
	default:
		return fmt.Errorf("annotation %d has an unknown vehicle outcome %q", i.ID, i.VehicleStatus)
	}
}

func (s AnnotationShape) check(id int) error {
	switch s.Kind {
	case "polygon":
		if len(s.Points) < 3 || len(s.Strokes) > 0 {
			return fmt.Errorf("annotation %d has an invalid polygon", id)
		}
		for _, point := range s.Points {
			if !point.valid() {
				return fmt.Errorf("annotation %d has an invalid polygon point", id)
			}
		}
	case "box":
		if len(s.Points) > 0 || len(s.Strokes) > 0 ||
			!finite(s.X) || !finite(s.Y) || !finite(s.Width) || !finite(s.Height) ||
			s.X < 0 || s.Y < 0 || s.Width <= 0 || s.Height <= 0 {
			return fmt.Errorf("annotation %d has an invalid box", id)
		}
	case "mask":
		if len(s.Points) > 0 || len(s.Strokes) == 0 {
			return fmt.Errorf("annotation %d has an invalid mask", id)
		}
		for _, stroke := range s.Strokes {
			if len(stroke.Points) == 0 || !finite(stroke.Radius) || stroke.Radius <= 0 {
				return fmt.Errorf("annotation %d has an invalid brush stroke", id)
			}
			for _, point := range stroke.Points {
				if !point.valid() {
					return fmt.Errorf("annotation %d has an invalid brush point", id)
				}
			}
		}
	default:
		return fmt.Errorf("annotation %d has an unknown shape %q", id, s.Kind)
	}
	return nil
}

func (p AnnotationPoint) valid() bool {
	return finite(p.X) && finite(p.Y) && p.X >= 0 && p.Y >= 0
}

func finite(value float64) bool {
	return !math.IsNaN(value) && !math.IsInf(value, 0)
}

// interventionAlone are the answers that cannot be chosen with another.
var interventionAlone = map[string]string{"none": "none", CannotTell: "cannot tell"}

func checkInterventions(list []string) error {
	if len(list) == 0 {
		return errors.New("a stuck vehicle needs an intervention, none, or cannot tell")
	}
	if err := checkInterventionIDs(list); err != nil {
		return err
	}
	for _, id := range list {
		if label, alone := interventionAlone[id]; alone && len(list) > 1 {
			return fmt.Errorf("intervention: %q cannot be chosen with another answer", label)
		}
	}
	return nil
}

func checkInterventionIDs(list []string) error {
	seen := map[string]bool{}
	for _, id := range list {
		if !has(Interventions, id) {
			return fmt.Errorf("%q is not one of the answers for the intervention", id)
		}
		if seen[id] {
			return fmt.Errorf("the intervention lists %s twice", id)
		}
		seen[id] = true
	}
	return nil
}

func checkVehicles(what string, v []VehicleCount, passing bool) error {
	seen := map[string]bool{}
	for _, c := range v {
		if !has(Vehicles, c.Kind) {
			return fmt.Errorf("%q is not a kind of vehicle in the list of %s", c.Kind, what)
		}
		if seen[c.Kind] {
			return fmt.Errorf("%s lists %s twice", what, c.Kind)
		}
		seen[c.Kind] = true
		if c.Count != nil && *c.Count < 1 {
			return fmt.Errorf("%s: a count is a whole number from 1; leave it empty when not counted", what)
		}
		if c.Count != nil && c.Kind == CannotTell {
			return fmt.Errorf("%s: \"cannot tell\" takes no count", what)
		}
		if err := checkDifficulty(what, c, passing); err != nil {
			return err
		}
	}
	if seen[CannotTell] && len(v) > 1 {
		return fmt.Errorf("%s: \"cannot tell\" cannot be chosen with a kind of vehicle", what)
	}
	return nil
}

// checkDifficulty asks a vehicle passing for at least one grade, each once,
// with counts from 1; a vehicle stuck, and "cannot tell", take none.
func checkDifficulty(what string, c VehicleCount, passing bool) error {
	if !passing || c.Kind == CannotTell {
		if len(c.Difficulty) > 0 {
			return fmt.Errorf("%s: %s takes no grade of difficulty", what, c.Kind)
		}
		return nil
	}
	if c.Count != nil {
		return fmt.Errorf("%s: %s is counted grade by grade, not as a whole", what, c.Kind)
	}
	if len(c.Difficulty) == 0 {
		return fmt.Errorf("%s: choose how %s got through", what, label(Vehicles, c.Kind))
	}
	seen := map[string]bool{}
	for _, g := range c.Difficulty {
		if !has(Difficulty, g.Grade) {
			return fmt.Errorf("%s: %q is not a grade of difficulty", what, g.Grade)
		}
		if seen[g.Grade] {
			return fmt.Errorf("%s: %s lists the grade %s twice", what, c.Kind, g.Grade)
		}
		seen[g.Grade] = true
		if g.Count != nil && *g.Count < 1 {
			return fmt.Errorf("%s: a count is a whole number from 1; leave it empty when not counted", what)
		}
	}
	return nil
}

// label is an option's label, or its id when the list lacks it.
func label(list []Option, id string) string {
	for _, o := range list {
		if o.ID == id {
			return strings.ToLower(o.Label)
		}
	}
	return id
}

// ErrNoMunicipality refuses a place whose municipality is not known: the
// reserve cannot be checked for it.
var ErrNoMunicipality = errors.New("a frame needs the municipality it was filmed in: without it the reserve cannot be checked, so the frame is not kept")

// Check reports the first thing missing or out of place in a place.
func (p Place) Check() error {
	if err := choose("precision of the place", Precisions, p.Precision); err != nil {
		return err
	}
	if p.Precision == PrecisionUnknown {
		return ErrNoMunicipality
	}
	if (p.Lon == nil) != (p.Lat == nil) {
		return errors.New("give both the longitude and the latitude, or neither")
	}
	if p.Lon != nil && p.Precision != PrecisionExactKm {
		return errors.New("coordinates are kept only for an exact place; an approximate place is never stored as a point")
	}
	if p.Lon != nil && (math.IsNaN(*p.Lon) || math.IsNaN(*p.Lat) || math.Abs(*p.Lon) > 180 || math.Abs(*p.Lat) > 90) {
		return errors.New("the coordinates are not a longitude and a latitude")
	}
	if p.Km != nil {
		if math.IsNaN(*p.Km) || *p.Km < 0 {
			return errors.New("the km is a number from 0")
		}
		if err := choose("reference of the km", KmReferences, p.KmReference); err != nil {
			return err
		}
	} else if p.KmReference != "" {
		return errors.New("a reference of the km is given without a km")
	}
	switch p.Precision {
	case PrecisionExactKm:
		if p.Km == nil && p.Lon == nil {
			return errors.New("an exact place needs the km the video gives or the coordinates")
		}
		// StretchFrom and StretchTo may name the direction of the point, as
		// in "Medicilândia sentido Uruará, km 124". They do not make the
		// place a stretch while the km or the coordinates locate it.
	case PrecisionStretch:
		if p.StretchFrom == "" || p.StretchTo == "" {
			return errors.New("a stretch needs the two places it lies between")
		}
		// A km may be kept as context; only an exact place uses it as a point.
	case PrecisionMunicipality:
		if p.Km != nil || p.StretchFrom != "" || p.StretchTo != "" {
			return errors.New("a place known only by its municipality has no km and no stretch")
		}
	}
	if len(p.Municipalities) == 0 && p.Lon == nil {
		return ErrNoMunicipality
	}
	seen := map[string]bool{}
	for _, c := range p.Municipalities {
		if seen[c] {
			return errors.New("a municipality is listed twice")
		}
		seen[c] = true
	}
	return nil
}
