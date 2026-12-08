/*
Package road gives the road km of a position: the distance along the road
line from its first vertex, as TERRA-unicef measures it.

The line is TERRA-unicef's results/layers/br230_map/path_vertices.csv: one
row per vertex with lon, lat and km, the km being the length of the route up
to that vertex. The km is read from the file, not measured again: measured
with the haversine formula the same vertices end 3.3 km away from the file's
own km at the far end, and a point would then fall in the wrong stretch.
*/
package road

import (
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"sort"
	"strconv"
	"strings"
)

/*
The projection TERRA-unicef finds the nearest segment in
(terra_unicef/br230_map/road.py, CORRIDOR_CRS): equidistant cylindrical on
WGS 84, standard parallel 5.5° S, central meridian 50° W. PROJ's eqc is
spherical and takes the semi-major axis as the radius.
*/
const (
	semiMajorAxis    = 6378137.0
	standardParallel = -5.5
	centralMeridian  = -50.0
)

var cosStandard = math.Cos(standardParallel * math.Pi / 180)

func project(lon, lat float64) (x, y float64) {
	return semiMajorAxis * (lon - centralMeridian) * math.Pi / 180 * cosStandard,
		semiMajorAxis * lat * math.Pi / 180
}

func unproject(x, y float64) (lon, lat float64) {
	return x/(semiMajorAxis*math.Pi/180*cosStandard) + centralMeridian,
		y / (semiMajorAxis * math.Pi / 180)
}

// Line is a road as a list of vertices with their km.
type Line struct {
	x, y, km []float64
}

// ReadLine reads a CSV with lon, lat and km columns, the km never
// decreasing from one vertex to the next.
func ReadLine(path string) (*Line, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("read road line %s: %w", filepath.Base(path), err)
	}
	defer func() { _ = f.Close() }()
	r := csv.NewReader(f)
	header, err := r.Read()
	if err != nil {
		return nil, fmt.Errorf("read road line %s: %w", filepath.Base(path), err)
	}
	col := map[string]int{}
	for i, h := range header {
		col[strings.TrimSpace(strings.TrimPrefix(h, "\ufeff"))] = i
	}
	for _, c := range []string{"lon", "lat", "km"} {
		if _, ok := col[c]; !ok {
			return nil, fmt.Errorf("read road line %s: no %s column", filepath.Base(path), c)
		}
	}
	l := &Line{}
	for line := 2; ; line++ {
		rec, err := r.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("read road line %s: %w", filepath.Base(path), err)
		}
		var v [3]float64
		for i, c := range []string{"lon", "lat", "km"} {
			v[i], err = strconv.ParseFloat(strings.TrimSpace(rec[col[c]]), 64)
			if err != nil || math.IsNaN(v[i]) || math.IsInf(v[i], 0) {
				return nil, fmt.Errorf("read road line %s: line %d has %s %q, not a number", filepath.Base(path), line, c, rec[col[c]])
			}
		}
		if n := len(l.km); n > 0 && v[2] < l.km[n-1] {
			return nil, fmt.Errorf("read road line %s: the km goes back at line %d", filepath.Base(path), line)
		}
		x, y := project(v[0], v[1])
		l.x, l.y, l.km = append(l.x, x), append(l.y, y), append(l.km, v[2])
	}
	if len(l.km) < 2 {
		return nil, fmt.Errorf("read road line %s: a line needs two vertices", filepath.Base(path))
	}
	return l, nil
}

// Length is the km of the last vertex.
func (l *Line) Length() float64 { return l.km[len(l.km)-1] }

/*
PointAt returns the position at a road km, interpolated between the two
vertices of the segment that contains it. ok is false outside the line. It is
the inverse of Locate for a km on the line: the km is the file's, not one
measured again.
*/
func (l *Line) PointAt(km float64) (lon, lat float64, ok bool) {
	if math.IsNaN(km) || km < l.km[0] || km > l.km[len(l.km)-1] {
		return 0, 0, false
	}
	i := sort.Search(len(l.km), func(i int) bool { return l.km[i] >= km })
	if i < len(l.km) && l.km[i] == km {
		lon, lat = unproject(l.x[i], l.y[i])
		return lon, lat, true
	}
	// km lies between vertices i-1 and i, and i is not 0 or len.
	span := l.km[i] - l.km[i-1]
	share := 0.0
	if span > 0 {
		share = (km - l.km[i-1]) / span
	}
	x := l.x[i-1] + share*(l.x[i]-l.x[i-1])
	y := l.y[i-1] + share*(l.y[i]-l.y[i-1])
	lon, lat = unproject(x, y)
	return lon, lat, true
}

/*
Locate returns the road km of the point of the line nearest to a position,
and the distance to it in km, as TERRA-unicef's km_and_distance computes them:
the nearest segment in the projection, the share along it clipped to the
segment, and the km interpolated between its two vertices.
*/
func (l *Line) Locate(lon, lat float64) (km, distanceKm float64) {
	px, py := project(lon, lat)
	best, bestKm := math.Inf(1), 0.0
	for i := 0; i+1 < len(l.km); i++ {
		dx, dy := l.x[i+1]-l.x[i], l.y[i+1]-l.y[i]
		share := 0.0
		if d2 := dx*dx + dy*dy; d2 > 0 {
			share = math.Max(0, math.Min(1, ((px-l.x[i])*dx+(py-l.y[i])*dy)/d2))
		}
		qx, qy := l.x[i]+share*dx, l.y[i]+share*dy
		if d := math.Hypot(px-qx, py-qy); d < best {
			best, bestKm = d, l.km[i]+share*(l.km[i+1]-l.km[i])
		}
	}
	return bestKm, best / 1000
}
