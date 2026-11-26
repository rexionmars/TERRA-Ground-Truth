package road

import (
	"math"
	"os"
	"path/filepath"
	"testing"
)

func writeLine(t *testing.T, body string) string {
	t.Helper()
	path := filepath.Join(t.TempDir(), "path_vertices.csv")
	if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
		t.Fatal(err)
	}
	return path
}

func TestLocateInterpolatesTheFilesKmAlongTheNearestSegment(t *testing.T) {
	// Two segments along the equator-parallel at 3° S. The km of the file
	// is taken as given, even though it is not the measured length.
	l, err := ReadLine(writeLine(t, "lon,lat,km\n-54,-3,2500\n-53,-3,2600\n-52,-3,2800\n"))
	if err != nil {
		t.Fatal(err)
	}
	if l.Length() != 2800 {
		t.Fatalf("length = %v", l.Length())
	}
	km, d := l.Locate(-53.5, -3.01)
	if math.Abs(km-2550) > 1e-6 {
		t.Fatalf("km halfway along the first segment = %v, want 2550", km)
	}
	// 0.01° of latitude is 1.113 km in the equidistant projection.
	if math.Abs(d-1.11319) > 1e-3 {
		t.Fatalf("distance = %v km, want 1.113", d)
	}
	if km, _ := l.Locate(-52.5, -3); math.Abs(km-2700) > 1e-6 {
		t.Fatalf("km halfway along the second segment = %v, want 2700", km)
	}
	// Past the end the share is clipped to the last vertex.
	if km, _ := l.Locate(-51, -3); km != 2800 {
		t.Fatalf("km past the end = %v, want 2800", km)
	}
}

func TestALineWhoseKmGoesBackIsRefused(t *testing.T) {
	for name, body := range map[string]string{
		"back":   "lon,lat,km\n-54,-3,10\n-53,-3,5\n",
		"one":    "lon,lat,km\n-54,-3,0\n",
		"nokm":   "lon,lat\n-54,-3\n-53,-3\n",
		"letter": "lon,lat,km\n-54,-3,x\n-53,-3,1\n",
	} {
		if _, err := ReadLine(writeLine(t, body)); err == nil {
			t.Errorf("the line %s was read", name)
		}
	}
}
