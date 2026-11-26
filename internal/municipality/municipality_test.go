package municipality

import (
	"archive/zip"
	"bytes"
	"encoding/binary"
	"math"
	"os"
	"path/filepath"
	"testing"
)

// square is a closed ring around (x, y) with half-side h.
func square(x, y, h float64) []float64 {
	return []float64{x - h, y - h, x - h, y + h, x + h, y + h, x + h, y - h, x - h, y - h}
}

// writeShapefileZip writes polygons as IBGE ships them: a zip of .shp, .dbf
// and .prj with the columns CD_MUN, NM_MUN and SIGLA_UF.
func writeShapefileZip(t *testing.T, prj string, ps []Polygon) string {
	t.Helper()
	var shp bytes.Buffer
	le, be := binary.LittleEndian, binary.BigEndian
	header := make([]byte, 100)
	be.PutUint32(header[0:], 9994)
	le.PutUint32(header[28:], 1000)
	le.PutUint32(header[32:], shapePolygon)
	shp.Write(header)
	for i, p := range ps {
		points := 0
		for _, r := range p.Rings {
			points += len(r) / 2
		}
		content := make([]byte, 44+4*len(p.Rings)+16*points)
		le.PutUint32(content[0:], shapePolygon)
		le.PutUint32(content[36:], uint32(len(p.Rings)))
		le.PutUint32(content[40:], uint32(points))
		at, k := 0, 44+4*len(p.Rings)
		for j, r := range p.Rings {
			le.PutUint32(content[44+4*j:], uint32(at))
			for _, v := range r {
				le.PutUint64(content[k:], math.Float64bits(v))
				k += 8
			}
			at += len(r) / 2
		}
		rec := make([]byte, 8)
		be.PutUint32(rec[0:], uint32(i+1))
		be.PutUint32(rec[4:], uint32(len(content)/2))
		shp.Write(rec)
		shp.Write(content)
	}
	b := shp.Bytes()
	be.PutUint32(b[24:], uint32(len(b)/2))

	fields := []struct {
		name string
		n    int
	}{{"CD_MUN", 7}, {"NM_MUN", 40}, {"SIGLA_UF", 2}}
	rowLen := 1
	for _, f := range fields {
		rowLen += f.n
	}
	var dbf bytes.Buffer
	h := make([]byte, 32)
	h[0] = 3
	le.PutUint32(h[4:], uint32(len(ps)))
	le.PutUint16(h[8:], uint16(32+32*len(fields)+1))
	le.PutUint16(h[10:], uint16(rowLen))
	dbf.Write(h)
	for _, f := range fields {
		d := make([]byte, 32)
		copy(d, f.name)
		d[11] = 'C'
		d[16] = byte(f.n)
		dbf.Write(d)
	}
	dbf.WriteByte(0x0D)
	pad := func(s string, n int) []byte {
		out := bytes.Repeat([]byte(" "), n)
		copy(out, s)
		return out
	}
	for _, p := range ps {
		dbf.WriteByte(' ')
		dbf.Write(pad(p.Code, 7))
		dbf.Write(pad(p.Name, 40))
		dbf.Write(pad(p.State, 2))
	}

	path := filepath.Join(t.TempDir(), "municipalities.zip")
	f, err := os.Create(path)
	if err != nil {
		t.Fatal(err)
	}
	zw := zip.NewWriter(f)
	for name, data := range map[string][]byte{"mun.shp": b, "mun.dbf": dbf.Bytes(), "mun.prj": []byte(prj)} {
		w, err := zw.Create(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := w.Write(data); err != nil {
			t.Fatal(err)
		}
	}
	if err := zw.Close(); err != nil {
		t.Fatal(err)
	}
	if err := f.Close(); err != nil {
		t.Fatal(err)
	}
	return path
}

const geographic = `GEOGCS["GCS_SIRGAS_2000",DATUM["D_SIRGAS_2000",SPHEROID["GRS_1980",6378137.0,298.257222101]],PRIMEM["Greenwich",0.0],UNIT["Degree",0.0174532925199433]]`

func TestBoundariesReadFromAZippedShapefileFindTheMunicipalityOfAPoint(t *testing.T) {
	// The second municipality has a hole in which the first one's island lies.
	path := writeShapefileZip(t, geographic, []Polygon{
		{Municipality{"1500001", "Uruará", "PA"}, [][]float64{square(-53.5, -3.7, 0.5), square(-52, -3.7, 0.1)}},
		{Municipality{"1500002", "Medicilândia", "PA"}, [][]float64{square(-52, -3.7, 0.4), square(-52, -3.7, 0.2)}},
	})
	b, err := ReadBoundaries(path)
	if err != nil {
		t.Fatal(err)
	}
	for _, c := range []struct {
		lon, lat float64
		code     string
	}{
		{-53.5, -3.7, "1500001"}, // inside the first part
		{-52.3, -3.7, "1500002"}, // in the ring of the second
		{-52, -3.7, "1500001"},   // on the island, in the hole of the second
		{-52.15, -3.7, ""},       // in the hole, off the island
		{-40, -3.7, ""},          // outside both
	} {
		m, ok := b.At(c.lon, c.lat)
		if ok != (c.code != "") || m.Code != c.code {
			t.Errorf("At(%v, %v) = %+v, %v; want %q", c.lon, c.lat, m, ok, c.code)
		}
	}
	if m, ok := b.ByCode("1500002"); !ok || m.Name != "Medicilândia" || m.State != "PA" {
		t.Fatalf("ByCode = %+v, %v", m, ok)
	}
	all := b.All()
	if len(all) != 2 || all[0].Name != "Medicilândia" {
		t.Fatalf("All is not sorted by name: %+v", all)
	}
}

func TestBoundariesInAProjectedSystemAreRefused(t *testing.T) {
	path := writeShapefileZip(t, `PROJCS["SIRGAS 2000 / UTM zone 22S",GEOGCS["SIRGAS 2000"]]`, []Polygon{
		{Municipality{"1500001", "A", "PA"}, [][]float64{square(500000, 9500000, 1000)}},
	})
	if _, err := ReadBoundaries(path); err == nil {
		t.Fatal("a projected shapefile was read as longitude and latitude")
	}
}

func TestAReserveIsReadByCodeAndRecognisesItsNamesWithoutAccents(t *testing.T) {
	path := filepath.Join(t.TempDir(), "reserve.csv")
	if err := os.WriteFile(path, []byte("municipality_code,municipality_name,state\n1500003,São Félix do Xingu,PA\n1300004,Lábrea,AM\n"), 0o644); err != nil {
		t.Fatal(err)
	}
	r, err := ReadReserve(path)
	if err != nil {
		t.Fatal(err)
	}
	if r.Len() != 2 || !r.Holds("1500003") || r.Holds("1500001") {
		t.Fatalf("reserve holds the wrong codes: %v", r.Codes())
	}
	for _, typed := range []string{"sao felix do xingu", "  SÃO  Félix do Xingu ", "labrea"} {
		if !r.NamesReserved(typed) {
			t.Errorf("%q was not recognised as a reserved name", typed)
		}
	}
	if r.NamesReserved("Uruará") || r.NamesReserved("") {
		t.Fatal("an open or empty name was taken as reserved")
	}
}

func TestAReserveWithoutCodesOrWithABadCodeIsRefused(t *testing.T) {
	dir := t.TempDir()
	for name, body := range map[string]string{
		"empty.csv":   "municipality_code,municipality_name,state\n",
		"short.csv":   "municipality_code\n150001\n",
		"nocode.csv":  "code\n1500001\n",
		"letters.csv": "municipality_code\nPA00001\n",
	} {
		path := filepath.Join(dir, name)
		if err := os.WriteFile(path, []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
		if _, err := ReadReserve(path); err == nil {
			t.Errorf("%s was read as a reserve", name)
		}
	}
}
