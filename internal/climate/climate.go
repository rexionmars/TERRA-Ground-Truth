package climate

import (
	"fmt"
	"math"
	"strconv"
	"strings"
	"time"
)

const (
	Unknown             = "unknown"
	PublicationDateOnly = "publication_date"
	RainThresholdMM     = 1.0
)

// Request is a climate query. Latitude and Longitude are the point the place
// resolved to, not necessarily the place's own fields: a km counted from
// Altamira becomes a point through the project's calibration. PointSource
// names how it was found, so the observation says where it was measured.
type Request struct {
	FrameID            int64
	Revision           int
	RecordedDate       string
	RecordedTime       string
	DateSource         string
	Latitude           *float64
	Longitude          *float64
	PointSource        string
	KmStated           *float64
	KmReference        string
	KmZero             *float64
	PointUncertaintyKm *float64
}

type Source struct {
	Dataset     string `json:"dataset"`
	Version     string `json:"version"`
	Provider    string `json:"provider"`
	Resolution  string `json:"resolution"`
	Attribution string `json:"attribution"`
	License     string `json:"license"`
	Status      string `json:"status"`
	Reason      string `json:"reason"`
}

type Measurement struct {
	Key    string   `json:"key"`
	Label  string   `json:"label"`
	Value  *float64 `json:"value"`
	Unit   string   `json:"unit"`
	Period string   `json:"period"`
	Source string   `json:"source"`
	Reason string   `json:"reason"`
}

type Snapshot struct {
	FrameID            int64         `json:"frame_id"`
	Revision           int           `json:"revision"`
	RecordedDate       string        `json:"recorded_date"`
	RecordedTime       string        `json:"recorded_time"`
	DateSource         string        `json:"date_source"`
	Latitude           *float64      `json:"latitude"`
	Longitude          *float64      `json:"longitude"`
	PointSource        string        `json:"point_source"`
	KmStated           *float64      `json:"km_stated"`
	KmReference        string        `json:"km_reference"`
	KmZero             *float64      `json:"km_zero"`
	PointUncertaintyKm *float64      `json:"point_uncertainty_km"`
	RetrievedAt        string        `json:"retrieved_at"`
	Timezone           string        `json:"timezone"`
	Status             string        `json:"status"`
	Reason             string        `json:"reason"`
	Sources            []Source      `json:"sources"`
	Measurements       []Measurement `json:"measurements"`
}

type Eligibility struct {
	Date      time.Time
	HasTime   bool
	RecordAt  time.Time
	Latitude  float64
	Longitude float64
}

func (r Request) Eligible() (Eligibility, string) {
	if r.FrameID < 1 || r.Revision < 1 {
		return Eligibility{}, "the frame must be saved before climate data can be linked"
	}
	if r.DateSource == PublicationDateOnly {
		return Eligibility{}, "the only known date is the platform publication date, not the recording date"
	}
	date, err := time.Parse(time.DateOnly, r.RecordedDate)
	if err != nil || r.RecordedDate == Unknown {
		return Eligibility{}, "a valid recording date is required"
	}
	if r.Latitude == nil || r.Longitude == nil {
		return Eligibility{}, "a point is required: coordinates, or a km counted from Altamira"
	}
	lat, lon := *r.Latitude, *r.Longitude
	if math.IsNaN(lat) || math.IsInf(lat, 0) || lat < -90 || lat > 90 ||
		math.IsNaN(lon) || math.IsInf(lon, 0) || lon < -180 || lon > 180 {
		return Eligibility{}, "the point is outside WGS 84 bounds"
	}
	out := Eligibility{Date: date, Latitude: lat, Longitude: lon}
	if r.RecordedTime != "" && r.RecordedTime != Unknown {
		t, err := time.Parse("15:04", r.RecordedTime)
		if err != nil {
			return Eligibility{}, "the recording time must be HH:MM or unknown"
		}
		out.HasTime = true
		out.RecordAt = time.Date(date.Year(), date.Month(), date.Day(), t.Hour(), t.Minute(), 0, 0, time.UTC)
	}
	return out, ""
}

func DateString(date time.Time) string {
	return date.Format(time.DateOnly)
}

func DailyRainWindows(date time.Time, rain map[string]float64) []Measurement {
	windows := []struct {
		key   string
		label string
		days  int
	}{
		{"precip_24h", "Precipitation, previous full day", 1},
		{"precip_48h", "Precipitation, previous 2 full days", 2},
		{"precip_72h", "Precipitation, previous 3 full days", 3},
		{"precip_5d", "Precipitation, previous 5 full days", 5},
		{"precip_7d", "Precipitation, previous 7 full days", 7},
	}
	out := make([]Measurement, 0, len(windows)+1)
	for _, w := range windows {
		var total float64
		missing := ""
		for offset := 1; offset <= w.days; offset++ {
			day := DateString(date.AddDate(0, 0, -offset))
			value, ok := rain[day]
			if !ok || math.IsNaN(value) || math.IsInf(value, 0) {
				missing = "daily precipitation is unavailable for " + day
				break
			}
			total += value
		}
		m := Measurement{Key: w.key, Label: w.label, Unit: "mm", Period: "complete local calendar days ending before the recording date"}
		if missing != "" {
			m.Reason = missing
		} else {
			m.Value = &total
		}
		out = append(out, m)
	}
	lastRain, found, complete := DaysSinceRain(date, rain, 30)
	days := Measurement{
		Key: "days_since_rain", Label: "Days since significant rain", Unit: "days",
		Period: "up to 30 complete local calendar days before the recording date",
	}
	if found {
		days.Value = &lastRain
	} else if !complete {
		days.Reason = "daily precipitation is incomplete in the preceding 30 days"
	} else {
		days.Reason = "no day with at least 1 mm was found in the preceding 30 days"
	}
	out = append(out, days)
	return out
}

func DaysSinceRain(date time.Time, rain map[string]float64, maxDays int) (float64, bool, bool) {
	for offset := 1; offset <= maxDays; offset++ {
		value, ok := rain[DateString(date.AddDate(0, 0, -offset))]
		if !ok || math.IsNaN(value) || math.IsInf(value, 0) {
			return 0, false, false
		}
		if value >= RainThresholdMM {
			return float64(offset), true, true
		}
	}
	return 0, false, true
}

func ParseDateTime(date, clock string, loc *time.Location) (time.Time, error) {
	if loc == nil {
		return time.Time{}, fmt.Errorf("parse local climate time: timezone is missing")
	}
	if clock == "" || clock == Unknown {
		return time.ParseInLocation(time.DateOnly, date, loc)
	}
	if _, err := time.Parse("15:04", clock); err != nil {
		return time.Time{}, fmt.Errorf("parse recording time: %w", err)
	}
	return time.ParseInLocation("2006-01-02 15:04", date+" "+clock, loc)
}

func OptionalNumber(value float64) *float64 {
	if math.IsNaN(value) || math.IsInf(value, 0) {
		return nil
	}
	return &value
}

func ParseFloat(value string) (float64, bool) {
	value = strings.TrimSpace(value)
	if value == "" || value == "-" || strings.EqualFold(value, "nan") {
		return 0, false
	}
	v, err := strconv.ParseFloat(value, 64)
	return v, err == nil && !math.IsNaN(v) && !math.IsInf(v, 0)
}
