/*
Package municipality says which municipality a place is in and whether that
municipality is reserved.

Boundaries are read from IBGE's municipal boundaries as IBGE ships them: a zip
holding one shapefile (.shp, .dbf, .prj) in geographic coordinates, such as
Mun_Amazonia_Legal_2024_shp.zip. The reserve is a CSV of IBGE municipality
codes. Both are read whole into memory and never written.
*/
package municipality

import (
	"archive/zip"
	"bytes"
	"encoding/binary"
	"encoding/csv"
	"errors"
	"fmt"
	"io"
	"math"
	"os"
	"path/filepath"
	"regexp"
	"sort"
	"strings"
)

// Municipality is one IBGE municipality.
type Municipality struct {
	Code  string `json:"code"`
	Name  string `json:"name"`
	State string `json:"state"`
}

type polygon struct {
	Municipality
	minX, minY, maxX, maxY float64
	rings                  [][]float64
}

// Boundaries are the polygons of a set of municipalities.
type Boundaries struct {
	polygons []polygon
	byCode   map[string]int
}

// shapePolygon is the shapefile type of a polygon without Z or M (ESRI
// Shapefile Technical Description, 1998, table 1).
const (
	shapeNull    = 0
	shapePolygon = 5
)

/*
ReadBoundaries reads a zipped shapefile of municipal polygons. The zip must
hold exactly one .shp and one .dbf, the .dbf must have the columns CD_MUN,
NM_MUN and SIGLA_UF that IBGE's files carry, and the .prj, when present, must
describe geographic coordinates: a projected file would put every point in
the wrong polygon without saying so.
*/
func ReadBoundaries(path string) (*Boundaries, error) {
	zr, err := zip.OpenReader(path)
	if err != nil {
		return nil, fmt.Errorf("read municipal boundaries %s: %w", filepath.Base(path), err)
	}
	defer func() { _ = zr.Close() }()
	members := map[string]*zip.File{}
	for _, f := range zr.File {
		ext := strings.ToLower(filepath.Ext(f.Name))
		if ext != ".shp" && ext != ".dbf" && ext != ".prj" {
			continue
		}
		if members[ext] != nil {
			return nil, fmt.Errorf("read municipal boundaries: the zip holds more than one %s file", ext)
		}
		members[ext] = f
	}
	if members[".shp"] == nil || members[".dbf"] == nil {
		return nil, errors.New("read municipal boundaries: the zip holds no .shp and .dbf pair")
	}
	if prj := members[".prj"]; prj != nil {
		b, err := readMember(prj)
		if err != nil {
			return nil, err
		}
		if !strings.HasPrefix(strings.ToUpper(strings.TrimSpace(string(b))), "GEOGCS") {
			return nil, errors.New("read municipal boundaries: the shapefile is not in geographic coordinates (its .prj is not a GEOGCS)")
		}
	}
	shp, err := readMember(members[".shp"])
	if err != nil {
		return nil, err
	}
	dbf, err := readMember(members[".dbf"])
	if err != nil {
		return nil, err
	}
	shapes, err := parseShapes(shp)
	if err != nil {
		return nil, fmt.Errorf("read municipal boundaries: %w", err)
	}
	attrs, err := parseDBF(dbf, "CD_MUN", "NM_MUN", "SIGLA_UF")
	if err != nil {
		return nil, fmt.Errorf("read municipal boundaries: %w", err)
	}
	if len(attrs) != len(shapes) {
		return nil, fmt.Errorf("read municipal boundaries: the .dbf has %d rows for %d shapes", len(attrs), len(shapes))
	}
	ps := make([]Polygon, 0, len(shapes))
	for i, rings := range shapes {
		if len(rings) == 0 {
			continue
		}
		ps = append(ps, Polygon{
			Municipality: Municipality{Code: attrs[i][0], Name: attrs[i][1], State: attrs[i][2]},
			Rings:        rings,
		})
	}
	b, err := NewBoundaries(ps)
	if err != nil {
		return nil, fmt.Errorf("read municipal boundaries: %w", err)
	}
	return b, nil
}

// Polygon is a municipality's outline: every ring of every part, each ring
// as x0, y0, x1, y1, … in longitude and latitude.
type Polygon struct {
	Municipality
	Rings [][]float64
}

// NewBoundaries indexes a set of outlines. Every code must be seven digits
// and appear once.
func NewBoundaries(ps []Polygon) (*Boundaries, error) {
	b := &Boundaries{byCode: map[string]int{}}
	for i, p := range ps {
		if !codePattern.MatchString(p.Code) {
			return nil, fmt.Errorf("polygon %d has the code %q, not seven digits", i+1, p.Code)
		}
		if _, dup := b.byCode[p.Code]; dup {
			return nil, fmt.Errorf("the code %s appears twice", p.Code)
		}
		q := polygon{Municipality: p.Municipality, rings: p.Rings,
			minX: math.Inf(1), minY: math.Inf(1), maxX: math.Inf(-1), maxY: math.Inf(-1)}
		for _, r := range p.Rings {
			if len(r)%2 != 0 {
				return nil, fmt.Errorf("a ring of %s has an odd number of coordinates", p.Code)
			}
			for k := 0; k < len(r); k += 2 {
				q.minX, q.maxX = math.Min(q.minX, r[k]), math.Max(q.maxX, r[k])
				q.minY, q.maxY = math.Min(q.minY, r[k+1]), math.Max(q.maxY, r[k+1])
			}
		}
		b.byCode[p.Code] = len(b.polygons)
		b.polygons = append(b.polygons, q)
	}
	return b, nil
}

// The members of IBGE's zip are about 80 MB; a member past 512 MB is not
// a municipal boundary file and is not read.
const maxMemberBytes = 512 << 20

func readMember(f *zip.File) ([]byte, error) {
	if f.UncompressedSize64 > maxMemberBytes {
		return nil, fmt.Errorf("read municipal boundaries: %s has %d MB, past the limit of %d MB",
			f.Name, f.UncompressedSize64>>20, maxMemberBytes>>20)
	}
	r, err := f.Open()
	if err != nil {
		return nil, fmt.Errorf("read municipal boundaries %s: %w", f.Name, err)
	}
	defer func() { _ = r.Close() }()
	b, err := io.ReadAll(io.LimitReader(r, maxMemberBytes+1))
	if err != nil {
		return nil, fmt.Errorf("read municipal boundaries %s: %w", f.Name, err)
	}
	return b, nil
}

// parseShapes reads the records of a .shp file of polygons. Counts are
// checked against the bytes left before anything is allocated, so a corrupt
// file fails instead of exhausting memory.
func parseShapes(b []byte) ([][][]float64, error) {
	if len(b) < 100 || binary.BigEndian.Uint32(b[0:4]) != 9994 {
		return nil, errors.New("the .shp file has no shapefile header")
	}
	if t := binary.LittleEndian.Uint32(b[32:36]); t != shapePolygon {
		return nil, fmt.Errorf("the .shp file holds shapes of type %d, not polygons (type 5)", t)
	}
	var out [][][]float64
	pos := 100
	for pos+8 <= len(b) {
		words := int(binary.BigEndian.Uint32(b[pos+4 : pos+8]))
		start, end := pos+8, pos+8+2*words
		if words < 2 || end > len(b) {
			return nil, fmt.Errorf("shape %d runs past the end of the file", len(out)+1)
		}
		rec := b[start:end]
		pos = end
		switch t := binary.LittleEndian.Uint32(rec[0:4]); t {
		case shapeNull:
			out = append(out, nil)
			continue
		case shapePolygon:
		default:
			return nil, fmt.Errorf("shape %d has type %d, not a polygon", len(out)+1, t)
		}
		if len(rec) < 44 {
			return nil, fmt.Errorf("shape %d is shorter than a polygon header", len(out)+1)
		}
		f := func(off int) float64 { return math.Float64frombits(binary.LittleEndian.Uint64(rec[off : off+8])) }
		var rings [][]float64
		parts := int(binary.LittleEndian.Uint32(rec[36:40]))
		points := int(binary.LittleEndian.Uint32(rec[40:44]))
		if parts < 0 || points < 0 || 44+4*parts+16*points != len(rec) {
			return nil, fmt.Errorf("shape %d declares %d parts and %d points that its %d bytes cannot hold", len(out)+1, parts, points, len(rec))
		}
		first := make([]int, parts+1)
		for i := range parts {
			first[i] = int(binary.LittleEndian.Uint32(rec[44+4*i:]))
		}
		first[parts] = points
		xy := 44 + 4*parts
		for i := range parts {
			if first[i] < 0 || first[i] > first[i+1] {
				return nil, fmt.Errorf("shape %d has parts out of order", len(out)+1)
			}
			ring := make([]float64, 0, 2*(first[i+1]-first[i]))
			for k := first[i]; k < first[i+1]; k++ {
				ring = append(ring, f(xy+16*k), f(xy+16*k+8))
			}
			rings = append(rings, ring)
		}
		out = append(out, rings)
	}
	return out, nil
}

// parseDBF reads the named text columns of every row of a dBASE III file,
// in UTF-8 as IBGE's .cpg declares.
func parseDBF(b []byte, names ...string) ([][]string, error) {
	if len(b) < 32 {
		return nil, errors.New("the .dbf file has no header")
	}
	rows := int(binary.LittleEndian.Uint32(b[4:8]))
	headerLen := int(binary.LittleEndian.Uint16(b[8:10]))
	rowLen := int(binary.LittleEndian.Uint16(b[10:12]))
	if headerLen > len(b) || rowLen < 1 || headerLen+rows*rowLen > len(b) {
		return nil, fmt.Errorf("the .dbf file declares %d rows of %d bytes that it cannot hold", rows, rowLen)
	}
	type field struct{ off, n int }
	fields := map[string]field{}
	off := 1 // the deletion flag
	for d := 32; d+32 <= headerLen && b[d] != 0x0D; d += 32 {
		name := string(bytes.TrimRight(b[d:d+11], "\x00 "))
		n := int(b[d+16])
		fields[strings.ToUpper(name)] = field{off, n}
		off += n
	}
	if off > rowLen {
		return nil, errors.New("the .dbf fields are longer than its rows")
	}
	want := make([]field, len(names))
	for i, n := range names {
		f, ok := fields[n]
		if !ok {
			return nil, fmt.Errorf("the .dbf file has no column %s", n)
		}
		want[i] = f
	}
	out := make([][]string, 0, rows)
	for r := range rows {
		row := b[headerLen+r*rowLen : headerLen+(r+1)*rowLen]
		vals := make([]string, len(want))
		for i, f := range want {
			vals[i] = strings.TrimSpace(string(row[f.off : f.off+f.n]))
		}
		out = append(out, vals)
	}
	return out, nil
}

// contains is the even–odd rule over every ring of the polygon, which takes
// holes and several parts as the shapefile draws them.
func (p *polygon) contains(x, y float64) bool {
	if x < p.minX || x > p.maxX || y < p.minY || y > p.maxY {
		return false
	}
	in := false
	for _, r := range p.rings {
		n := len(r) / 2
		for i, j := 0, n-1; i < n; j, i = i, i+1 {
			xi, yi, xj, yj := r[2*i], r[2*i+1], r[2*j], r[2*j+1]
			if (yi > y) != (yj > y) && x < (xj-xi)*(y-yi)/(yj-yi)+xi {
				in = !in
			}
		}
	}
	return in
}

// At returns the municipality whose polygon holds the point, or false when
// none of the file's does.
func (b *Boundaries) At(lon, lat float64) (Municipality, bool) {
	for i := range b.polygons {
		if b.polygons[i].contains(lon, lat) {
			return b.polygons[i].Municipality, true
		}
	}
	return Municipality{}, false
}

// ByCode returns the municipality with an IBGE code.
func (b *Boundaries) ByCode(code string) (Municipality, bool) {
	i, ok := b.byCode[code]
	if !ok {
		return Municipality{}, false
	}
	return b.polygons[i].Municipality, true
}

// All lists the file's municipalities by name, then state.
func (b *Boundaries) All() []Municipality {
	out := make([]Municipality, len(b.polygons))
	for i, p := range b.polygons {
		out[i] = p.Municipality
	}
	sort.Slice(out, func(i, j int) bool {
		if out[i].Name != out[j].Name {
			return Fold(out[i].Name) < Fold(out[j].Name)
		}
		return out[i].State < out[j].State
	})
	return out
}

var codePattern = regexp.MustCompile(`^\d{7}$`)

// Reserve is the set of municipalities whose data is kept out of the work.
type Reserve struct {
	codes map[string]bool
	// names holds each reserved municipality's folded name and state, so a
	// name typed into the form can be recognised without being shown.
	names map[string]bool
}

/*
ReadReserve reads a CSV with a municipality_code column of seven-digit IBGE
codes and, optionally, municipality_name and state columns. A file without
a single code is refused: an empty reserve would let every place through.
*/
func ReadReserve(path string) (*Reserve, error) {
	f, err := os.Open(path)
	if err != nil {
		return nil, fmt.Errorf("read reserve %s: %w", filepath.Base(path), err)
	}
	defer func() { _ = f.Close() }()
	r := csv.NewReader(f)
	header, err := r.Read()
	if err != nil {
		return nil, fmt.Errorf("read reserve %s: %w", filepath.Base(path), err)
	}
	col := map[string]int{}
	for i, h := range header {
		col[strings.TrimSpace(strings.TrimPrefix(h, "\ufeff"))] = i
	}
	ci, ok := col["municipality_code"]
	if !ok {
		return nil, fmt.Errorf("read reserve %s: no municipality_code column", filepath.Base(path))
	}
	ni, hasName := col["municipality_name"]
	si, hasState := col["state"]
	res := &Reserve{codes: map[string]bool{}, names: map[string]bool{}}
	for line := 2; ; line++ {
		rec, err := r.Read()
		if errors.Is(err, io.EOF) {
			break
		}
		if err != nil {
			return nil, fmt.Errorf("read reserve %s: %w", filepath.Base(path), err)
		}
		code := strings.TrimSpace(rec[ci])
		if !codePattern.MatchString(code) {
			return nil, fmt.Errorf("read reserve %s: line %d has the code %q, not seven digits", filepath.Base(path), line, code)
		}
		res.codes[code] = true
		if hasName && hasState {
			res.names[nameKey(rec[ni], rec[si])] = true
		}
	}
	if len(res.codes) == 0 {
		return nil, fmt.Errorf("read reserve %s: the file lists no municipality", filepath.Base(path))
	}
	return res, nil
}

// Len is the number of reserved municipalities.
func (r *Reserve) Len() int { return len(r.codes) }

// Codes lists the reserved codes in order.
func (r *Reserve) Codes() []string {
	out := make([]string, 0, len(r.codes))
	for c := range r.codes {
		out = append(out, c)
	}
	sort.Strings(out)
	return out
}

// Holds reports whether a municipality code is reserved.
func (r *Reserve) Holds(code string) bool { return r.codes[code] }

// NamesReserved reports whether a typed name, folded, is the name of a
// reserved municipality in any state.
func (r *Reserve) NamesReserved(name string) bool {
	q := Fold(name)
	if q == "" {
		return false
	}
	for k := range r.names {
		if strings.SplitN(k, "|", 2)[0] == q {
			return true
		}
	}
	return false
}

func nameKey(name, state string) string {
	return Fold(name) + "|" + strings.ToUpper(strings.TrimSpace(state))
}

// accents maps the accented letters of Portuguese names to their base letter.
var accents = strings.NewReplacer(
	"á", "a", "à", "a", "â", "a", "ã", "a", "ä", "a",
	"é", "e", "è", "e", "ê", "e", "ë", "e",
	"í", "i", "ì", "i", "î", "i", "ï", "i",
	"ó", "o", "ò", "o", "ô", "o", "õ", "o", "ö", "o",
	"ú", "u", "ù", "u", "û", "u", "ü", "u",
	"ç", "c", "ñ", "n",
	"'", "", "\u2019", "", "-", " ",
)

// Fold is a name in lower case, without accents, apostrophes or repeated
// spaces, for matching what a person types against a file's spelling.
func Fold(s string) string {
	return strings.Join(strings.Fields(accents.Replace(strings.ToLower(s))), " ")
}
