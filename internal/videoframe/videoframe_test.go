package videoframe

import (
	"errors"
	"os"
	"path/filepath"
	"strings"
	"testing"

	"terra-ground-truth/internal/municipality"
	"terra-ground-truth/internal/road"
)

func ptr[T any](v T) *T { return &v }

func square(x, y, h float64) []float64 {
	return []float64{x - h, y - h, x - h, y + h, x + h, y + h, x + h, y - h, x - h, y - h}
}

// testReferences has two open municipalities and one reserved, side by side
// on a road at 3.5° S whose km runs from 2500 at 54° W to 2700 at 52° W.
func testReferences(t *testing.T) *References {
	t.Helper()
	b, err := municipality.NewBoundaries([]municipality.Polygon{
		{Municipality: municipality.Municipality{Code: "1500001", Name: "Uruará", State: "PA"}, Rings: [][]float64{square(-53.5, -3.5, 0.5)}},
		{Municipality: municipality.Municipality{Code: "1500002", Name: "Medicilândia", State: "PA"}, Rings: [][]float64{square(-52.5, -3.5, 0.5)}},
		{Municipality: municipality.Municipality{Code: "1500003", Name: "Closed Town", State: "PA"}, Rings: [][]float64{square(-51.5, -3.5, 0.5)}},
	})
	if err != nil {
		t.Fatal(err)
	}
	dir := t.TempDir()
	reserve := filepath.Join(dir, "reserve.csv")
	line := filepath.Join(dir, "path_vertices.csv")
	if err := os.WriteFile(reserve, []byte("municipality_code,municipality_name,state\n1500003,Closed Town,PA\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(line, []byte("lon,lat,km\n-54,-3.5,2500\n-52,-3.5,2700\n-50,-3.5,2900\n"), 0o644); err != nil {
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
	refs := &References{Boundaries: b, Reserve: r, Road: l}
	if err := refs.Check(); err != nil {
		t.Fatal(err)
	}
	return refs
}

func TestAPlaceInAReservedMunicipalityIsRefusedWithoutItsName(t *testing.T) {
	refs := testReferences(t)
	for name, p := range map[string]Place{
		"chosen":      {Precision: PrecisionMunicipality, Municipalities: []string{"1500003"}},
		"stretch":     {Precision: PrecisionStretch, StretchFrom: "A", StretchTo: "B", Municipalities: []string{"1500002", "1500003"}},
		"coordinates": {Precision: PrecisionExactKm, Lon: ptr(-51.4), Lat: ptr(-3.5)},
		// A reserved municipality chosen is refused even when the
		// coordinates fall in an open one.
		"chosen, coordinates open": {Precision: PrecisionExactKm, Lon: ptr(-53.4), Lat: ptr(-3.5), Municipalities: []string{"1500003"}},
	} {
		got, err := refs.Resolve(p)
		if !errors.Is(err, ErrReserved) {
			t.Errorf("%s: err = %v, want ErrReserved", name, err)
		}
		if got.Found != nil || got.Precision != "" {
			t.Errorf("%s: a refused place returned %+v", name, got)
		}
		if err != nil && strings.Contains(err.Error(), "Closed Town") {
			t.Errorf("%s: the refusal names the municipality", name)
		}
	}
}

func TestAPlaceWithCoordinatesGetsItsMunicipalityAndRoadKm(t *testing.T) {
	refs := testReferences(t)
	got, err := refs.Resolve(Place{Precision: PrecisionExactKm, Lon: ptr(-52.8), Lat: ptr(-3.4), Km: ptr(147.0), KmReference: "from_altamira"})
	if err != nil {
		t.Fatal(err)
	}
	if len(got.Found) != 1 || got.Found[0].Code != "1500002" || got.Municipalities[0] != "1500002" {
		t.Fatalf("found = %+v, municipalities = %v", got.Found, got.Municipalities)
	}
	if got.RoadKm == nil || *got.RoadKm < 2619.99 || *got.RoadKm > 2620.01 {
		t.Fatalf("road km = %v, want 2620", got.RoadKm)
	}
	if got.RoadDistanceKm == nil || *got.RoadDistanceKm < 11 || *got.RoadDistanceKm > 11.2 {
		t.Fatalf("distance = %v, want 11.1 km", got.RoadDistanceKm)
	}
	if _, err := refs.Resolve(Place{Precision: PrecisionExactKm, Lon: ptr(-53.4), Lat: ptr(-3.5), Municipalities: []string{"1500002"}}); err == nil {
		t.Fatal("coordinates in one municipality were kept with another chosen")
	}
	out, err := refs.Resolve(Place{Precision: PrecisionExactKm, Lon: ptr(-40.0), Lat: ptr(-7.0)})
	if err != nil || !out.OutsideBoundaries || len(out.Found) != 0 {
		t.Fatalf("a point outside the boundary file: %+v, %v", out, err)
	}
}

func TestAPlaceNeedsItsMunicipalityAndKeepsCoordinatesOnlyWhenExact(t *testing.T) {
	// A place may carry the km and the direction together, as the videos do;
	// the precision class says whether the km locates it.
	if err := (Place{Precision: PrecisionExactKm, Km: ptr(124.0), KmReference: "from_altamira",
		StretchFrom: "Medicilândia", StretchTo: "Uruará", Municipalities: []string{"1500002"}}).Check(); err != nil {
		t.Fatalf("exact km with a direction: %v", err)
	}
	if err := (Place{Precision: PrecisionStretch, StretchFrom: "Medicilândia", StretchTo: "Uruará",
		Km: ptr(124.0), KmReference: "from_altamira", Municipalities: []string{"1500002", "1500001"}}).Check(); err != nil {
		t.Fatalf("stretch with a km as context: %v", err)
	}
	refs := testReferences(t)
	for name, p := range map[string]Place{
		"unknown":            {Precision: PrecisionUnknown},
		"no municipality":    {Precision: PrecisionMunicipality},
		"stretch, no ends":   {Precision: PrecisionStretch, StretchFrom: "Uruará", Municipalities: []string{"1500001"}},
		"approximate point":  {Precision: PrecisionMunicipality, Lon: ptr(-53.5), Lat: ptr(-3.5), Municipalities: []string{"1500001"}},
		"stretch with point": {Precision: PrecisionStretch, StretchFrom: "A", StretchTo: "B", Lon: ptr(-53.5), Lat: ptr(-3.5)},
		"exact, nothing":     {Precision: PrecisionExactKm, Municipalities: []string{"1500001"}},
		"km, no reference":   {Precision: PrecisionExactKm, Km: ptr(147.0), Municipalities: []string{"1500001"}},
		"lon only":           {Precision: PrecisionExactKm, Lon: ptr(-53.5), Municipalities: []string{"1500001"}},
		"not in the file":    {Precision: PrecisionMunicipality, Municipalities: []string{"1700001"}},
	} {
		if _, err := refs.Resolve(p); err == nil {
			t.Errorf("%s: the place was accepted", name)
		}
	}
	if _, err := refs.Resolve(Place{Precision: PrecisionUnknown}); !errors.Is(err, ErrNoMunicipality) {
		t.Fatalf("an unknown place: %v, want ErrNoMunicipality", err)
	}
	ok, err := refs.Resolve(Place{Precision: PrecisionStretch, StretchFrom: "Uruará", StretchTo: "Medicilândia",
		Municipalities: []string{"1500001", "1500002"}})
	if err != nil || len(ok.Found) != 2 || ok.RoadKm != nil {
		t.Fatalf("a stretch across two open municipalities: %+v, %v", ok, err)
	}
}

func TestAnExactKmBecomesAPointThroughTheLocalKmCalibration(t *testing.T) {
	refs := testReferences(t)
	// Local km 0 is road km 2484.4; local km 115.6 is road km 2600, at 53° W.
	p := Place{Precision: PrecisionExactKm, Km: ptr(115.6), KmReference: "from_altamira"}
	lat, lon, source, ok := refs.Point(p, 2484.4)
	if !ok || source != "km_from_altamira" || lat != -3.5 || lon != -53 {
		t.Fatalf("point of local km 115.6 = %v, %v, %q, %t; want -3.5, -53, km_from_altamira", lat, lon, source, ok)
	}
	// Coordinates are used as they are.
	p = Place{Precision: PrecisionExactKm, Lon: ptr(-52.8), Lat: ptr(-3.4)}
	lat, lon, source, ok = refs.Point(p, 2484.4)
	if !ok || source != "coordinates" || lat != -3.4 || lon != -52.8 {
		t.Fatalf("point of coordinates = %v, %v, %q, %t", lat, lon, source, ok)
	}
	// A km of another reference, or a stretch, gives no point.
	if _, _, _, ok := refs.Point(Place{Precision: PrecisionExactKm, Km: ptr(115.6), KmReference: "snv_marker"}, 2484.4); ok {
		t.Fatal("a km of an uncalibrated reference became a point")
	}
	if _, _, _, ok := refs.Point(Place{Precision: PrecisionStretch, StretchFrom: "Medicilândia", StretchTo: "Uruará", Km: ptr(115.6), KmReference: "from_altamira"}, 2484.4); ok {
		t.Fatal("a stretch became a point")
	}
}

func TestADirectionOfAnExactPlaceDoesNotMakeItTouchTheReserve(t *testing.T) {
	refs := testReferences(t)
	exact := Place{Precision: PrecisionExactKm, Lon: ptr(-53.5), Lat: ptr(-3.5),
		Municipalities: []string{"1500001"}, StretchFrom: "Uruará", StretchTo: "Closed Town"}
	if refs.TouchesReserve(exact) {
		t.Fatal("the direction of an exact place made it touch the reserve")
	}
	stretch := exact
	stretch.Precision = PrecisionStretch
	if !refs.TouchesReserve(stretch) {
		t.Fatal("a stretch ending at a reserved municipality was accepted")
	}
	unfinished := exact
	unfinished.Precision = ""
	if !refs.TouchesReserve(unfinished) {
		t.Fatal("an unfinished place naming a reserved municipality was taken into the draft")
	}
}

func TestTheTestYearsAreFlaggedOutsideTheExceptionsAlreadySeen(t *testing.T) {
	near := ptr(3.0)
	for _, c := range []struct {
		name                string
		recorded, published string
		key                 string
		km, distance        *float64
		inTest              bool
	}{
		{"before the test years", "2019-03-10", "2019-04-01", "youtube:aaaaaaaaaaa", nil, nil, false},
		{"in a test year", "2025-02-01", "2025-02-03", "youtube:aaaaaaaaaaa", nil, nil, true},
		{"2023 is a test year", "2023-01-01", Unknown, "youtube:aaaaaaaaaaa", nil, nil, true},
		{"a video already seen", "2026-04-16", "2026-04-25", "youtube:eEpudFQD1PQ", nil, nil, false},
		{"2024 at road km 2,600", "2024-12-19", Unknown, "youtube:aaaaaaaaaaa", ptr(2600.0), near, false},
		{"2024 at road km 2,700, past the stretch", "2024-12-19", Unknown, "youtube:aaaaaaaaaaa", ptr(2700.0), near, true},
		{"2026 at road km 2,600", "2026-02-01", Unknown, "youtube:aaaaaaaaaaa", ptr(2600.0), near, true},
		{"2024 in the stretch but far from the road", "2024-12-19", Unknown, "youtube:aaaaaaaaaaa", ptr(2600.0), ptr(40.0), true},
		{"2024 without a road km", "2024-12-19", Unknown, "youtube:aaaaaaaaaaa", nil, nil, true},
		{"date unknown, published before", Unknown, "2022-12-31", "youtube:aaaaaaaaaaa", nil, nil, false},
		{"date unknown, published in a test year", Unknown, "2023-01-02", "youtube:aaaaaaaaaaa", nil, nil, true},
		{"both dates unknown", Unknown, Unknown, "youtube:aaaaaaaaaaa", nil, nil, true},
	} {
		got := FrameTestPeriod(c.recorded, c.published, c.key, c.km, c.distance)
		if got.InTest != c.inTest || got.Reason == "" {
			t.Errorf("%s: %+v, want in test %v", c.name, got, c.inTest)
		}
	}
}

func TestAVideoIsNamedTheSameWhateverFormItsAddressTakes(t *testing.T) {
	for _, raw := range []string{
		"https://youtu.be/eEpudFQD1PQ",
		"https://youtu.be/eEpudFQD1PQ?si=abc",
		"https://www.youtube.com/watch?v=eEpudFQD1PQ&t=42s",
		"https://m.youtube.com/watch?v=eEpudFQD1PQ",
		"https://www.youtube.com/shorts/eEpudFQD1PQ",
	} {
		if k, err := VideoKey(raw); err != nil || k != "youtube:eEpudFQD1PQ" {
			t.Errorf("VideoKey(%q) = %q, %v", raw, k, err)
		}
	}
	if k, err := VideoKey("https://www.instagram.com/reel/C1x2y3/?igsh=x"); err != nil || k != "instagram.com/reel/C1x2y3" {
		t.Fatalf("an Instagram reel: %q, %v", k, err)
	}
	for _, bad := range []string{"youtu.be/eEpudFQD1PQ", "https://www.youtube.com/", "https://youtu.be/short", "ftp://x.org/v", "https://tiktok.com"} {
		if _, err := VideoKey(bad); err == nil {
			t.Errorf("%q was taken as a video", bad)
		}
	}
	if PlatformOf("https://youtu.be/eEpudFQD1PQ") != "youtube" || PlatformOf("https://vm.tiktok.com/ZM1/") != "tiktok" ||
		PlatformOf("https://www.tiktok.com/@x/video/1") != "tiktok" {
		t.Fatal("the platform was not guessed from the address")
	}
}

func TestAnAnswerIsCompleteOnlyWithEveryClosedListAnswered(t *testing.T) {
	good := Answer{
		RecordedDate: "2026-04-16", RecordedTime: Unknown, DateSource: "stated_in_video",
		Place:     Place{Precision: PrecisionMunicipality, Municipalities: []string{"1500001"}},
		Mechanism: "mud", Surface: "wet", StandingWater: "yes", RutDepth: "quarter_to_half",
		VehiclesStuck: []VehicleCount{{Kind: "truck_loaded", Count: ptr(2)}, {Kind: "school_bus"}},
		VehiclesPassing: []VehicleCount{{Kind: "car", Difficulty: []GradeCount{
			{Grade: "with_help", Count: ptr(1)}, {Grade: "normal", Count: ptr(2)}}}},
		Interventions: []string{"people_pushing", "towed_by_tractor"},
	}
	good.Normalize()
	if err := good.Check(); err != nil {
		t.Fatal(err)
	}
	if good.Interventions[0] != "towed_by_tractor" {
		t.Fatalf("interventions are not in the order of the list: %v", good.Interventions)
	}
	if d := good.VehiclesPassing[0].Difficulty; d[0].Grade != "normal" || *d[0].Count != 2 {
		t.Fatalf("grades are not in the order of the list: %+v", d)
	}
	if good.VehiclesStuck[0].Kind != "school_bus" {
		t.Fatalf("vehicles are not in the order of the list: %+v", good.VehiclesStuck)
	}
	for name, change := range map[string]func(a *Answer){
		"no mechanism":                               func(a *Answer) { a.Mechanism = "" },
		"mechanism not listed":                       func(a *Answer) { a.Mechanism = "landslide" },
		"date as day/month":                          func(a *Answer) { a.RecordedDate = "16/04/2026" },
		"time without colon":                         func(a *Answer) { a.RecordedTime = "1900" },
		"no date source":                             func(a *Answer) { a.DateSource = "" },
		"zero count":                                 func(a *Answer) { a.VehiclesStuck = []VehicleCount{{Kind: "car", Count: ptr(0)}} },
		"cannot tell and a kind":                     func(a *Answer) { a.VehiclesPassing = []VehicleCount{{Kind: CannotTell}, {Kind: "car"}} },
		"vehicle twice":                              func(a *Answer) { a.VehiclesPassing = []VehicleCount{{Kind: "car"}, {Kind: "car"}} },
		"observations too long":                      func(a *Answer) { a.Observations = strings.Repeat("a", MaxObservations+1) },
		"no intervention for a legacy stuck vehicle": func(a *Answer) { a.Interventions = nil },
		"passing without grade":                      func(a *Answer) { a.VehiclesPassing = []VehicleCount{{Kind: "car"}} },
		"passing counted whole": func(a *Answer) {
			a.VehiclesPassing = []VehicleCount{{Kind: "car", Count: ptr(2), Difficulty: []GradeCount{{Grade: "normal"}}}}
		},
		"grade not listed": func(a *Answer) {
			a.VehiclesPassing = []VehicleCount{{Kind: "car", Difficulty: []GradeCount{{Grade: "flying"}}}}
		},
		"grade twice": func(a *Answer) {
			a.VehiclesPassing = []VehicleCount{{Kind: "car", Difficulty: []GradeCount{{Grade: "slow"}, {Grade: "slow"}}}}
		},
		"grade count zero": func(a *Answer) {
			a.VehiclesPassing = []VehicleCount{{Kind: "car", Difficulty: []GradeCount{{Grade: "slow", Count: ptr(0)}}}}
		},
		"stuck with a grade": func(a *Answer) {
			a.VehiclesStuck = []VehicleCount{{Kind: "car", Difficulty: []GradeCount{{Grade: "slow"}}}}
		},
		"none and towing":         func(a *Answer) { a.Interventions = []string{"none", "towed_by_vehicle"} },
		"cannot tell and gravel":  func(a *Answer) { a.Interventions = []string{"gravel_added", CannotTell} },
		"intervention not listed": func(a *Answer) { a.Interventions = []string{"helicopter"} },
	} {
		a := good
		change(&a)
		if err := a.Check(); err == nil {
			t.Errorf("%s: the answer was accepted", name)
		}
	}
}

func TestVehicleAssessmentsOnInstancesProduceTheFrameVehicleAnswers(t *testing.T) {
	answer := Answer{
		RecordedDate: "2026-04-16", RecordedTime: Unknown, DateSource: "stated_in_video",
		Place:     Place{Precision: PrecisionMunicipality, Municipalities: []string{"1500001"}},
		Mechanism: "mud", Surface: "wet", StandingWater: "yes", RutDepth: "quarter_to_half",
		Annotations: &AnnotationSet{
			Version: AnnotationFormatVersion,
			Instances: []AnnotationInstance{
				{
					ID: 1, ClassKey: "car", VehicleStatus: "stuck",
					Interventions: []string{"towed_by_vehicle", "gravel_added"},
					Shape:         AnnotationShape{Kind: "box", Width: 1, Height: 1},
				},
				{
					ID: 2, ClassKey: "car", VehicleStatus: "passing", Difficulty: "normal",
					Shape: AnnotationShape{Kind: "box", X: 2, Width: 1, Height: 1},
				},
				{
					ID: 3, ClassKey: "loaded_truck", VehicleStatus: "passing", Difficulty: "with_help",
					Shape: AnnotationShape{Kind: "box", X: 4, Width: 1, Height: 1},
				},
			},
		},
	}
	answer.Normalize()
	if err := answer.Check(); err != nil {
		t.Fatal(err)
	}
	if len(answer.VehiclesStuck) != 1 || answer.VehiclesStuck[0].Kind != "car" ||
		answer.VehiclesStuck[0].Count == nil || *answer.VehiclesStuck[0].Count != 1 {
		t.Fatalf("stuck vehicles = %+v", answer.VehiclesStuck)
	}
	if len(answer.VehiclesPassing) != 2 || answer.VehiclesPassing[0].Kind != "car" ||
		answer.VehiclesPassing[0].Difficulty[0].Grade != "normal" ||
		*answer.VehiclesPassing[0].Difficulty[0].Count != 1 ||
		answer.VehiclesPassing[1].Kind != "truck_loaded" ||
		answer.VehiclesPassing[1].Difficulty[0].Grade != "with_help" {
		t.Fatalf("passing vehicles = %+v", answer.VehiclesPassing)
	}
	if strings.Join(answer.Interventions, ",") != "towed_by_vehicle,gravel_added" {
		t.Fatalf("interventions = %v", answer.Interventions)
	}
}

func TestLinkedRecoveryDerivesTheSpecificTowIntervention(t *testing.T) {
	sourceID := 2
	answer := Answer{
		Annotations: &AnnotationSet{
			Version: AnnotationFormatVersion,
			Instances: []AnnotationInstance{
				{
					ID: 1, ClassKey: "car", VehicleStatus: "stuck",
					RecoveryVehicleID: &sourceID,
					Shape:             AnnotationShape{Kind: "box", Width: 1, Height: 1},
				},
				{
					ID: 2, ClassKey: "tractor", VehicleStatus: "passing", Difficulty: "normal",
					Shape: AnnotationShape{Kind: "box", X: 2, Width: 1, Height: 1},
				},
			},
		},
	}

	answer.Normalize()
	if err := answer.Annotations.Check(); err != nil {
		t.Fatal(err)
	}
	if strings.Join(answer.Interventions, ",") != "towed_by_tractor" {
		t.Fatalf("interventions = %v, want the linked tractor's tow method", answer.Interventions)
	}
}

func TestRecoveryLinksRequireAnotherVehicleAndRespectTheKnownTowLimit(t *testing.T) {
	linkedSet := func(sourceClass, targetClass string, sourceID int) *AnnotationSet {
		source := AnnotationInstance{
			ID: 2, ClassKey: sourceClass,
			Shape: AnnotationShape{Kind: "box", X: 2, Width: 1, Height: 1},
		}
		if _, vehicle := vehicleClassKinds[sourceClass]; vehicle {
			source.VehicleStatus = "passing"
			source.Difficulty = "normal"
		}
		return &AnnotationSet{
			Version: AnnotationFormatVersion,
			Instances: []AnnotationInstance{
				{
					ID: 1, ClassKey: targetClass, VehicleStatus: "stuck",
					RecoveryVehicleID: &sourceID,
					Shape:             AnnotationShape{Kind: "box", Width: 1, Height: 1},
				},
				source,
			},
		}
	}

	if err := linkedSet("atv", "car", 2).Check(); err != nil {
		t.Fatalf("an ATV pulling a car was refused: %v", err)
	}
	for name, set := range map[string]*AnnotationSet{
		"ATV cannot pull a loaded truck": linkedSet("atv", "loaded_truck", 2),
		"missing source":                 linkedSet("car", "car", 99),
		"source is not a vehicle":        linkedSet("person", "car", 2),
		"vehicle cannot pull itself": {
			Version: AnnotationFormatVersion,
			Instances: []AnnotationInstance{{
				ID: 1, ClassKey: "car", VehicleStatus: "stuck",
				RecoveryVehicleID: ptr(1),
				Shape:             AnnotationShape{Kind: "box", Width: 1, Height: 1},
			}},
		},
	} {
		t.Run(name, func(t *testing.T) {
			if err := set.Check(); err == nil {
				t.Fatal("invalid recovery link was accepted")
			}
		})
	}
}

func TestAnnotationFormatTwoRemainsReadable(t *testing.T) {
	legacy := &AnnotationSet{
		Version: 2,
		Instances: []AnnotationInstance{{
			ID: 1, ClassKey: "car", VehicleStatus: "stuck",
			Interventions: []string{"towed_by_vehicle"},
			Shape:         AnnotationShape{Kind: "box", Width: 1, Height: 1},
		}},
	}
	if err := legacy.Check(); err != nil {
		t.Fatalf("format 2 should remain readable: %v", err)
	}
}

func TestAnnotationSetsValidateTheirVersionAndShapeGeometry(t *testing.T) {
	valid := &AnnotationSet{
		Version: 1,
		Instances: []AnnotationInstance{
			{ID: 1, ClassKey: "atv", Shape: AnnotationShape{
				Kind: "polygon", Points: []AnnotationPoint{{X: 0, Y: 0}, {X: 8, Y: 0}, {X: 4, Y: 6}},
			}},
			{ID: 2, ClassKey: "person", Shape: AnnotationShape{
				Kind: "box", X: 1, Y: 2, Width: 3, Height: 4,
			}},
			{ID: 3, ClassKey: "mud", Shape: AnnotationShape{
				Kind: "mask", Strokes: []AnnotationStroke{{
					Points: []AnnotationPoint{{X: 2, Y: 3}, {X: 4, Y: 5}}, Radius: 6,
				}},
			}},
		},
	}
	if err := valid.Check(); err != nil {
		t.Fatal(err)
	}
	for name, set := range map[string]*AnnotationSet{
		"unsupported version": {Version: AnnotationFormatVersion + 1},
		"duplicate id": {
			Version: AnnotationFormatVersion,
			Instances: []AnnotationInstance{
				{ID: 1, ClassKey: "car", Shape: AnnotationShape{Kind: "box", Width: 1, Height: 1}},
				{ID: 1, ClassKey: "person", Shape: AnnotationShape{Kind: "box", Width: 1, Height: 1}},
			},
		},
		"invalid polygon": {
			Version: AnnotationFormatVersion,
			Instances: []AnnotationInstance{{
				ID: 1, ClassKey: "road_edge", Shape: AnnotationShape{Kind: "polygon", Points: []AnnotationPoint{{X: 1, Y: 1}}},
			}},
		},
		"invalid box": {
			Version: AnnotationFormatVersion,
			Instances: []AnnotationInstance{{
				ID: 1, ClassKey: "car", Shape: AnnotationShape{Kind: "box", X: -1, Width: 1, Height: 1},
			}},
		},
		"invalid brush radius": {
			Version: AnnotationFormatVersion,
			Instances: []AnnotationInstance{{
				ID: 1, ClassKey: "mud", Shape: AnnotationShape{Kind: "mask", Strokes: []AnnotationStroke{{
					Points: []AnnotationPoint{{X: 1, Y: 1}}, Radius: 0,
				}}},
			}},
		},
	} {
		t.Run(name, func(t *testing.T) {
			if err := set.Check(); err == nil {
				t.Fatal("invalid annotation set was accepted")
			}
		})
	}
}

func TestAStuckVehicleNeedsAnInterventionAndCanHaveSeveral(t *testing.T) {
	base := AnnotationSet{
		Version: AnnotationFormatVersion,
		Instances: []AnnotationInstance{{
			ID: 1, ClassKey: "atv", VehicleStatus: "stuck",
			Interventions: []string{"towed_by_vehicle", "gravel_added"},
			Shape:         AnnotationShape{Kind: "box", Width: 1, Height: 1},
		}},
	}
	if err := base.Check(); err != nil {
		t.Fatal(err)
	}
	base.Instances[0].Interventions = []string{"none", "gravel_added"}
	if err := base.Check(); err == nil {
		t.Fatal("none was combined with another intervention for the same vehicle")
	}
	base.Instances[0].Interventions = nil
	if err := base.Check(); err == nil {
		t.Fatal("a stuck vehicle without an intervention was accepted")
	}
}

func TestAnUnfinishedPlaceIsRecognisedAsTouchingTheReserve(t *testing.T) {
	refs := testReferences(t)
	for name, p := range map[string]Place{
		"listed":      {Municipalities: []string{"1500001", "1500003"}},
		"coordinates": {Lon: ptr(-51.4), Lat: ptr(-3.5)},
		"stretch end": {StretchFrom: "Uruará", StretchTo: "closed town"},
	} {
		if !refs.TouchesReserve(p) {
			t.Errorf("%s: a place pointing at the reserve was not recognised", name)
		}
	}
	if refs.TouchesReserve(Place{StretchFrom: "Uruará", Municipalities: []string{"1500001"}, Lon: ptr(-53.4), Lat: ptr(-3.5)}) {
		t.Fatal("an open place was taken as reserved")
	}
}
