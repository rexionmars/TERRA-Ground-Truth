package videoframe

import (
	"errors"
	"fmt"
	"slices"

	"terra-ground-truth/internal/municipality"
	"terra-ground-truth/internal/road"
)

// ErrReserved refuses a place in a reserved municipality. Its text names no
// municipality, and nothing about the place or its frame is stored.
var ErrReserved = errors.New("this place is in a reserved municipality: the frame is not kept and nothing about it is stored")

/*
CorridorKm is how far from the road line a position still counts as on the
road for its road km: the half-width of TERRA-unicef's corridor
(terra_unicef/br230_map/road.py, HALF_WIDTH_M = 25 000 m).
*/
const CorridorKm = 25.0

// References are the files a place is checked against.
type References struct {
	Boundaries *municipality.Boundaries
	Reserve    *municipality.Reserve
	Road       *road.Line
}

/*
Check makes sure every reserved municipality is in the boundary file. A
point outside the file's polygons is taken to be outside the reserve, which
holds only if the file has every reserved municipality.
*/
func (r *References) Check() error {
	missing := 0
	for _, code := range r.Reserve.Codes() {
		if _, ok := r.Boundaries.ByCode(code); !ok {
			missing++
		}
	}
	if missing > 0 {
		return fmt.Errorf("the reserve lists %d municipalities that the boundary file does not have, so a place in one could not be recognised; choose a boundary file that covers the whole reserve", missing)
	}
	return nil
}

// Resolved is a place after it was checked: the municipalities it is in,
// by name, and, for a position, its road km.
type Resolved struct {
	Place
	// Found are the municipalities of the place, all of them open.
	Found []municipality.Municipality `json:"found"`
	// OutsideBoundaries is set when the coordinates fall in none of the
	// boundary file's municipalities, which are those the reserve is in.
	OutsideBoundaries bool `json:"outside_boundaries"`
	// RoadKm is the road km of the nearest point of the road line, and
	// RoadDistanceKm how far the position is from it; both only for a
	// position.
	RoadKm         *float64 `json:"road_km"`
	RoadDistanceKm *float64 `json:"road_distance_km"`
}

/*
Resolve checks a place against the reserve and finds its municipalities and
road km. Every listed municipality is checked before the coordinates, so a
reserved one is refused even when the coordinates fall elsewhere. A place in
a reserved municipality returns ErrReserved and nothing else.
*/
func (r *References) Resolve(p Place) (Resolved, error) {
	if err := p.Check(); err != nil {
		return Resolved{}, err
	}
	for _, code := range p.Municipalities {
		if r.Reserve.Holds(code) {
			return Resolved{}, ErrReserved
		}
	}
	out := Resolved{Place: p}
	for _, code := range p.Municipalities {
		m, ok := r.Boundaries.ByCode(code)
		if !ok {
			return Resolved{}, fmt.Errorf("the municipality code %s is not in the boundary file; choose the municipality from the list", code)
		}
		out.Found = append(out.Found, m)
	}
	if p.Lon != nil {
		m, ok := r.Boundaries.At(*p.Lon, *p.Lat)
		switch {
		case ok && r.Reserve.Holds(m.Code):
			return Resolved{}, ErrReserved
		case ok && len(p.Municipalities) > 0 && !slices.Contains(p.Municipalities, m.Code):
			return Resolved{}, fmt.Errorf("the coordinates fall in %s (%s), not in the municipality chosen; correct one of the two", m.Name, m.State)
		case ok && len(p.Municipalities) == 0:
			out.Found = []municipality.Municipality{m}
			out.Municipalities = []string{m.Code}
		case !ok && len(p.Municipalities) > 0:
			return Resolved{}, errors.New("the coordinates fall outside every municipality of the boundary file, yet one of its municipalities was chosen; correct one of the two")
		case !ok:
			out.OutsideBoundaries = true
		}
		if r.Road != nil {
			km, d := r.Road.Locate(*p.Lon, *p.Lat)
			out.RoadKm, out.RoadDistanceKm = &km, &d
		}
	}
	return out, nil
}

/*
Point returns the position an exact place gives for a climate query: its
coordinates when it has them, or the point at its stated km when the km is
counted from Altamira and kmZero is the road km of local km 0. A place of
another precision returns no point, so a stretch stays an interval even when
a km is kept as context.
*/
func (r *References) Point(p Place, kmZero float64) (lat, lon float64, source string, ok bool) {
	if p.Precision != PrecisionExactKm {
		return 0, 0, "", false
	}
	if p.Lon != nil && p.Lat != nil {
		return *p.Lat, *p.Lon, "coordinates", true
	}
	if p.Km != nil && p.KmReference == "from_altamira" && r.Road != nil {
		lon, lat, ok := r.Road.PointAt(*p.Km + kmZero)
		if ok {
			return lat, lon, "km_from_altamira", true
		}
	}
	return 0, 0, "", false
}

/*
TouchesReserve reports whether anything of a place, complete or not, points
at a reserved municipality: a municipality listed, coordinates inside one, or
a stretch end typed as one's name. It is what keeps a place out of the draft
of a form, which is written before the place is finished.
*/
func (r *References) TouchesReserve(p Place) bool {
	for _, code := range p.Municipalities {
		if r.Reserve.Holds(code) {
			return true
		}
	}
	if p.Lon != nil && p.Lat != nil {
		if m, ok := r.Boundaries.At(*p.Lon, *p.Lat); ok && r.Reserve.Holds(m.Code) {
			return true
		}
	}
	// The two names give the direction of an exact place, not the extent of
	// it; only a place that may still be a stretch is refused by its ends.
	if p.Precision == PrecisionExactKm {
		return false
	}
	return r.Reserve.NamesReserved(p.StretchFrom) || r.Reserve.NamesReserved(p.StretchTo)
}
