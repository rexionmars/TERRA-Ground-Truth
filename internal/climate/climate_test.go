package climate

import (
	"context"
	"fmt"
	"net/http"
	"net/http/httptest"
	"strings"
	"testing"
	"time"
)

func TestPublicationDateAndPlacesWithoutAPointCannotBeClimateQueries(t *testing.T) {
	lat, lon := -3.2, -52.1
	base := Request{
		FrameID: 1, Revision: 1, RecordedDate: "2026-03-04",
		DateSource: "title", Latitude: &lat, Longitude: &lon,
	}
	cases := []struct {
		name   string
		change func(*Request)
		want   string
	}{
		{"publication date", func(r *Request) { r.DateSource = PublicationDateOnly }, "publication date"},
		{"unknown date", func(r *Request) { r.RecordedDate = Unknown }, "recording date"},
		{"no point", func(r *Request) { r.Latitude, r.Longitude = nil, nil }, "point is required"},
		{"invalid latitude", func(r *Request) { v := 91.0; r.Latitude = &v }, "WGS 84"},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			request := base
			tc.change(&request)
			if _, reason := request.Eligible(); !strings.Contains(reason, tc.want) {
				t.Fatalf("eligibility reason = %q, want it to contain %q", reason, tc.want)
			}
		})
	}
}

func TestAntecedentRainUsesOnlyCompleteDaysBeforeRecordingDate(t *testing.T) {
	date := time.Date(2026, 3, 10, 0, 0, 0, 0, time.UTC)
	rain := map[string]float64{}
	for offset := 1; offset <= 30; offset++ {
		day := DateString(date.AddDate(0, 0, -offset))
		rain[day] = 0
	}
	rain["2026-03-09"] = 0.4
	rain["2026-03-08"] = 1.2
	rain["2026-03-03"] = 2.0
	rain["2026-03-10"] = 900

	rows := DailyRainWindows(date, rain)
	values := map[string]*float64{}
	for _, row := range rows {
		values[row.Key] = row.Value
	}
	if values["precip_24h"] == nil || *values["precip_24h"] != 0.4 {
		t.Fatalf("24-hour antecedent = %v, want the previous full day only", values["precip_24h"])
	}
	if values["precip_48h"] == nil || *values["precip_48h"] != 1.6 {
		t.Fatalf("48-hour antecedent = %v, want the previous two full days", values["precip_48h"])
	}
	if values["precip_7d"] == nil || *values["precip_7d"] != 3.6 {
		t.Fatalf("7-day antecedent = %v, want only days before the recording date", values["precip_7d"])
	}
	if values["days_since_rain"] == nil || *values["days_since_rain"] != 2 {
		t.Fatalf("days since significant rain = %v, want 2 days at the 1 mm threshold", values["days_since_rain"])
	}
}

func TestDaysSinceRainIsUnavailableWhenAnyRecentDayIsMissing(t *testing.T) {
	date := time.Date(2026, 3, 10, 0, 0, 0, 0, time.UTC)
	rain := map[string]float64{
		"2026-03-09": 0,
		"2026-03-07": 5,
	}
	if days, found, complete := DaysSinceRain(date, rain, 30); found || complete || days != 0 {
		t.Fatalf("days since rain = %v, found %t, complete %t; want unavailable", days, found, complete)
	}
}

func TestRecordedTimeParsesInTheResolvedLocalTimezone(t *testing.T) {
	loc, err := time.LoadLocation("America/Belem")
	if err != nil {
		t.Fatal(err)
	}
	got, err := ParseDateTime("2026-03-10", "04:32", loc)
	if err != nil {
		t.Fatal(err)
	}
	if got.Location() != loc || got.Hour() != 4 || got.Minute() != 32 {
		t.Fatalf("local recording time = %s, want 04:32 in %s", got, loc)
	}
}

func TestOpenMeteoDailySummaryIsExplicitWhenRecordingTimeIsUnknown(t *testing.T) {
	data := openMeteoResponse{Timezone: "America/Belem"}
	for hour := range 24 {
		data.Hourly.Time = append(data.Hourly.Time, fmt.Sprintf("2026-03-10T%02d:00", hour))
		data.Hourly.Temperature = append(data.Hourly.Temperature, climateNumber(float64(hour)))
		data.Hourly.Humidity = append(data.Hourly.Humidity, climateNumber(70))
		data.Hourly.Precipitation = append(data.Hourly.Precipitation, climateNumber(1))
		data.Hourly.Rain = append(data.Hourly.Rain, climateNumber(0.5))
		data.Hourly.WindSpeed = append(data.Hourly.WindSpeed, climateNumber(2))
		data.Hourly.SoilMoisture = append(data.Hourly.SoilMoisture, climateNumber(0.3))
	}
	measurements := atmosphericMeasurements(data, time.Date(2026, 3, 10, 0, 0, 0, 0, time.UTC), Unknown)
	values := map[string]Measurement{}
	for _, m := range measurements {
		values[m.Key] = m
	}
	if values["air_temperature"].Value == nil || *values["air_temperature"].Value != 11.5 {
		t.Fatalf("daily air temperature = %v, want the mean of 24 hourly values", values["air_temperature"].Value)
	}
	if values["recorded_day_precipitation"].Value == nil || *values["recorded_day_precipitation"].Value != 24 {
		t.Fatalf("recording-date precipitation = %v, want the daily sum", values["recorded_day_precipitation"].Value)
	}
	if !strings.Contains(values["air_temperature"].Period, "sequence within that day is unknown") {
		t.Fatalf("daily period = %q, want the missing time limitation", values["air_temperature"].Period)
	}
}

func TestOpenMeteoDailySummaryAcceptsACompleteLocalDayWithADSTTransition(t *testing.T) {
	loc, err := time.LoadLocation("America/Sao_Paulo")
	if err != nil {
		t.Fatal(err)
	}
	data := openMeteoResponse{Timezone: loc.String()}
	start := time.Date(2018, 11, 4, 12, 0, 0, 0, loc).Add(-11 * time.Hour)
	for hour := start; DateString(hour) == "2018-11-04"; hour = hour.Add(time.Hour) {
		data.Hourly.Time = append(data.Hourly.Time, hour.Format("2006-01-02T15:04"))
		data.Hourly.Temperature = append(data.Hourly.Temperature, climateNumber(20))
		data.Hourly.Humidity = append(data.Hourly.Humidity, climateNumber(70))
		data.Hourly.Precipitation = append(data.Hourly.Precipitation, climateNumber(1))
		data.Hourly.Rain = append(data.Hourly.Rain, climateNumber(0.5))
		data.Hourly.WindSpeed = append(data.Hourly.WindSpeed, climateNumber(2))
		data.Hourly.SoilMoisture = append(data.Hourly.SoilMoisture, climateNumber(0.3))
	}
	if len(data.Hourly.Time) != 23 {
		t.Fatalf("fixture has %d hourly samples; want the 23-hour local day", len(data.Hourly.Time))
	}
	measurements := atmosphericMeasurements(data, time.Date(2018, 11, 4, 0, 0, 0, 0, time.UTC), Unknown)
	if measurements[0].Value == nil || *measurements[0].Value != 20 || measurements[0].Reason != "" {
		t.Fatalf("complete DST-day weather = %+v, want the mean of all 23 hours", measurements[0])
	}
}

func TestIMERGHalfHourlyRatesAreSummedByLocalCalendarDate(t *testing.T) {
	loc, err := time.LoadLocation("America/Belem")
	if err != nil {
		t.Fatal(err)
	}
	start := time.Date(2026, 3, 1, 0, 0, 0, 0, loc)
	var csv strings.Builder
	csv.WriteString("time,Grid/precipitation\n")
	for i := range 48 {
		timestamp := start.Add(time.Duration(i) * 30 * time.Minute)
		_, _ = fmt.Fprintf(&csv, "%s,2\n", timestamp.Format(time.RFC3339))
	}
	daily, err := parseIMERGCSV(strings.NewReader(csv.String()), loc)
	if err != nil {
		t.Fatal(err)
	}
	if daily["2026-03-01"] != 48 {
		t.Fatalf("IMERG local-day total = %v mm, want 48 mm from 48 half-hour rates", daily["2026-03-01"])
	}
}

func TestIMERGFetchPollsHarmonyJobAndDownloadsItsCSVResult(t *testing.T) {
	loc, err := time.LoadLocation("America/Belem")
	if err != nil {
		t.Fatal(err)
	}
	resultDate := time.Date(2026, 3, 1, 0, 0, 0, 0, loc)
	var csv strings.Builder
	csv.WriteString("time,Grid/precipitation\n")
	for i := range 48 {
		timestamp := resultDate.Add(time.Duration(i) * 30 * time.Minute)
		_, _ = fmt.Fprintf(&csv, "%s,2\n", timestamp.Format(time.RFC3339))
	}

	jobPolls := 0
	var server *httptest.Server
	server = httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		switch r.URL.Path {
		case "/position":
			if r.URL.Query().Get("serviceId") != imergServiceID {
				t.Errorf("serviceId = %q, want %q", r.URL.Query().Get("serviceId"), imergServiceID)
			}
			if r.URL.Query().Get("f") != "text/csv" {
				t.Errorf("output format = %q, want text/csv", r.URL.Query().Get("f"))
			}
			if got := r.Header.Get("Authorization"); got != "Bearer test-token" {
				t.Errorf("authorization header = %q, want bearer token", got)
			}
			w.Header().Set("Location", "/jobs/job-1")
			w.WriteHeader(http.StatusSeeOther)
		case "/jobs/job-1":
			jobPolls++
			w.Header().Set("Content-Type", "application/json")
			if jobPolls == 1 {
				_, _ = w.Write([]byte(`{"status":"running","progress":30}`))
				return
			}
			_, _ = fmt.Fprintf(w, `{"status":"successful","progress":100,"links":[{"rel":"data","href":%q}]}`, server.URL+"/result.csv")
		case "/result.csv":
			w.Header().Set("Content-Type", "text/csv; charset=utf-8")
			_, _ = w.Write([]byte(csv.String()))
		default:
			http.NotFound(w, r)
		}
	}))
	defer server.Close()

	date := time.Date(2026, 3, 2, 0, 0, 0, 0, loc)
	provider := Provider{
		Client:       server.Client(),
		HarmonyURL:   server.URL + "/position",
		PollInterval: time.Millisecond,
		PollLimit:    3,
	}
	daily, err := provider.fetchIMERG(
		context.Background(),
		Eligibility{Date: date, Latitude: -3.2, Longitude: -52.1},
		loc,
		"test-token",
		date.AddDate(0, 0, -32),
	)
	if err != nil {
		t.Fatal(err)
	}
	if daily["2026-03-01"] != 48 {
		t.Fatalf("daily IMERG precipitation = %v mm, want 48 mm", daily["2026-03-01"])
	}
	if jobPolls != 2 {
		t.Fatalf("Harmony job polled %d times, want running then successful", jobPolls)
	}
}

func TestIMERGResponseExplainsJSONInsteadOfCSV(t *testing.T) {
	loc, err := time.LoadLocation("America/Belem")
	if err != nil {
		t.Fatal(err)
	}
	_, err = parseIMERGCSVResponse(strings.NewReader(`{"status":"running"}`), "application/json", loc)
	if err == nil || !strings.Contains(err.Error(), "NASA returned JSON instead of the requested CSV") {
		t.Fatalf("parse error = %v, want a JSON-vs-CSV explanation", err)
	}
}

func TestHarmonyEarthdataRedirectIsReportedWithoutFollowingIt(t *testing.T) {
	redirects := 0
	server := httptest.NewTLSServer(http.HandlerFunc(func(w http.ResponseWriter, _ *http.Request) {
		redirects++
		w.Header().Set("Location", "https://urs.earthdata.nasa.gov/oauth/authorize")
		w.WriteHeader(http.StatusSeeOther)
	}))
	defer server.Close()

	request, err := http.NewRequest(http.MethodGet, server.URL+"/position", nil)
	if err != nil {
		t.Fatal(err)
	}
	provider := Provider{Client: server.Client()}
	_, err = provider.doHarmony(context.Background(), request, "test-token")
	if err == nil || !strings.Contains(err.Error(), "redirected the request to Earthdata Login") {
		t.Fatalf("Harmony error = %v, want an Earthdata Login redirect explanation", err)
	}
	if redirects != 1 {
		t.Fatalf("Harmony request count = %d, want one request without following the redirect", redirects)
	}
}

func climateNumber(v float64) *float64 { return &v }
