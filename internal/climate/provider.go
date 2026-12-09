package climate

import (
	"bytes"
	"context"
	"encoding/csv"
	"encoding/json"
	"errors"
	"fmt"
	"io"
	"math"
	"mime"
	"net/http"
	"net/url"
	"strconv"
	"strings"
	"time"
)

const (
	openMeteoArchiveURL = "https://archive-api.open-meteo.com/v1/archive"
	harmonyPositionURL  = "https://harmony.earthdata.nasa.gov/ogc-api-edr/1.1.0/collections/C2723754847-GES_DISC/position"
	imergVariable       = "V3156634706-GES_DISC"
	imergServiceID      = "S2739607260-GES_DISC"
)

type Provider struct {
	Client       *http.Client
	ArchiveURL   string
	HarmonyURL   string
	PollInterval time.Duration
	PollLimit    int
}

func NewProvider() Provider {
	return Provider{
		Client:       &http.Client{Timeout: 75 * time.Second},
		ArchiveURL:   openMeteoArchiveURL,
		HarmonyURL:   harmonyPositionURL,
		PollInterval: time.Second,
		PollLimit:    20,
	}
}

type openMeteoResponse struct {
	Timezone string `json:"timezone"`
	Hourly   struct {
		Time          []string   `json:"time"`
		Temperature   []*float64 `json:"temperature_2m"`
		Humidity      []*float64 `json:"relative_humidity_2m"`
		Precipitation []*float64 `json:"precipitation"`
		Rain          []*float64 `json:"rain"`
		WindSpeed     []*float64 `json:"wind_speed_10m"`
		SoilMoisture  []*float64 `json:"soil_moisture_0_to_7cm"`
	} `json:"hourly"`
}

type hourlySample struct {
	temp, humidity, rain, precipitation, wind, soil *float64
}

func (p Provider) Enrich(ctx context.Context, request Request, earthdataToken string) Snapshot {
	now := time.Now().UTC().Format(time.RFC3339)
	s := Snapshot{
		FrameID: request.FrameID, Revision: request.Revision,
		RecordedDate: request.RecordedDate, RecordedTime: request.RecordedTime,
		DateSource: request.DateSource, Latitude: request.Latitude, Longitude: request.Longitude,
		PointSource: request.PointSource, KmStated: request.KmStated,
		KmReference: request.KmReference, KmZero: request.KmZero,
		PointUncertaintyKm: request.PointUncertaintyKm,
		RetrievedAt:        now, Status: "unavailable",
		Sources: []Source{
			{Dataset: "ERA5-Land", Version: "Open-Meteo Historical Weather API", Provider: "Open-Meteo / ECMWF",
				Resolution: "0.1° (~11 km), hourly", Attribution: "Data from the European Centre for Medium-Range Weather Forecasts (ECMWF)",
				License: "CC BY 4.0; Open-Meteo free API is for non-commercial use", Status: "not queried"},
			{Dataset: "GPM IMERG Final", Version: "V07, GPM_3IMERGHH", Provider: "NASA GES DISC",
				Resolution: "0.1° (~10 km), 30-minute", Attribution: "NASA Global Precipitation Measurement (GPM) IMERG",
				License: "NASA data; cite the product and provider", Status: "not queried"},
		},
	}
	eligibility, reason := request.Eligible()
	if reason != "" {
		s.Reason = reason
		s.Measurements = unavailableMeasurements(reason)
		return s
	}
	if p.Client == nil {
		p.Client = &http.Client{Timeout: 75 * time.Second}
	}
	if p.PollInterval <= 0 {
		p.PollInterval = time.Second
	}
	if p.PollLimit <= 0 {
		p.PollLimit = 20
	}

	start := eligibility.Date.AddDate(0, 0, -32)
	meteo, err := p.fetchOpenMeteo(ctx, eligibility, start)
	if err != nil {
		s.Sources[0].Status = "unavailable"
		s.Sources[0].Reason = err.Error()
	} else {
		s.Timezone = meteo.Timezone
		s.Sources[0].Status = "available"
		s.Measurements = append(s.Measurements, atmosphericMeasurements(meteo, eligibility.Date, request.RecordedTime)...)
	}

	if strings.TrimSpace(earthdataToken) == "" {
		s.Sources[1].Status = "unavailable"
		s.Sources[1].Reason = "no Earthdata token is saved for the signed-in profile"
	} else if meteo.Timezone == "" {
		s.Sources[1].Status = "unavailable"
		s.Sources[1].Reason = "the local timezone could not be resolved from the weather service"
	} else {
		loc, err := time.LoadLocation(meteo.Timezone)
		if err != nil {
			s.Sources[1].Status = "unavailable"
			s.Sources[1].Reason = "the local timezone returned by the weather service is not available"
		} else {
			daily, err := p.fetchIMERG(ctx, eligibility, loc, earthdataToken, start)
			if err != nil {
				s.Sources[1].Status = "unavailable"
				s.Sources[1].Reason = err.Error()
			} else {
				s.Sources[1].Status = "available"
				windows := DailyRainWindows(eligibility.Date, daily)
				for i := range windows {
					windows[i].Source = "GPM IMERG Final"
					if windows[i].Key == "days_since_rain" {
						windows[i].Unit = "days"
					}
				}
				s.Measurements = append(s.Measurements, windows...)
			}
		}
	}

	if len(s.Measurements) == 0 {
		s.Measurements = unavailableMeasurements("no climate source returned usable data")
	}
	switch {
	case s.Sources[0].Status == "available" && s.Sources[1].Status == "available":
		s.Status = "available"
	case s.Sources[0].Status == "available" || s.Sources[1].Status == "available":
		s.Status = "partial"
	default:
		s.Status = "unavailable"
	}
	if s.Status != "available" {
		var reasons []string
		for _, source := range s.Sources {
			if source.Status == "unavailable" && source.Reason != "" {
				reasons = append(reasons, source.Dataset+": "+source.Reason)
			}
		}
		s.Reason = strings.Join(reasons, "; ")
	}
	return s
}

func unavailableMeasurements(reason string) []Measurement {
	keys := []struct{ key, label, unit, source string }{
		{"air_temperature", "Air temperature", "°C", "ERA5-Land"},
		{"relative_humidity", "Relative humidity", "%", "ERA5-Land"},
		{"recorded_day_precipitation", "Precipitation on recording date", "mm", "ERA5-Land"},
		{"rainfall_intensity", "Maximum hourly rainfall intensity on recording date", "mm/h", "ERA5-Land"},
		{"wind_speed", "Wind speed", "m/s", "ERA5-Land"},
		{"soil_moisture_0_7cm", "Soil moisture, 0–7 cm", "m³/m³", "ERA5-Land"},
	}
	out := make([]Measurement, 0, len(keys))
	for _, k := range keys {
		out = append(out, Measurement{Key: k.key, Label: k.label, Unit: k.unit, Source: k.source, Reason: reason})
	}
	for _, k := range []struct{ key, label, unit string }{
		{"precip_24h", "Precipitation, previous full day", "mm"},
		{"precip_48h", "Precipitation, previous 2 full days", "mm"},
		{"precip_72h", "Precipitation, previous 3 full days", "mm"},
		{"precip_5d", "Precipitation, previous 5 full days", "mm"},
		{"precip_7d", "Precipitation, previous 7 full days", "mm"},
		{"days_since_rain", "Days since significant rain", "days"},
	} {
		out = append(out, Measurement{Key: k.key, Label: k.label, Unit: k.unit, Source: "GPM IMERG Final", Reason: reason})
	}
	return out
}

func (p Provider) fetchOpenMeteo(ctx context.Context, e Eligibility, start time.Time) (openMeteoResponse, error) {
	u, err := url.Parse(p.ArchiveURL)
	if err != nil {
		return openMeteoResponse{}, errors.New("the Open-Meteo archive URL is invalid")
	}
	q := u.Query()
	q.Set("latitude", strconv.FormatFloat(e.Latitude, 'f', 6, 64))
	q.Set("longitude", strconv.FormatFloat(e.Longitude, 'f', 6, 64))
	q.Set("start_date", DateString(start))
	q.Set("end_date", DateString(e.Date))
	q.Set("hourly", "temperature_2m,relative_humidity_2m,precipitation,rain,wind_speed_10m,soil_moisture_0_to_7cm")
	q.Set("models", "era5_land")
	q.Set("timezone", "auto")
	q.Set("wind_speed_unit", "ms")
	q.Set("precipitation_unit", "mm")
	u.RawQuery = q.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return openMeteoResponse{}, fmt.Errorf("prepare Open-Meteo request: %w", err)
	}
	resp, err := p.Client.Do(req)
	if err != nil {
		return openMeteoResponse{}, fmt.Errorf("request ERA5-Land weather data: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		return openMeteoResponse{}, fmt.Errorf("Open-Meteo returned HTTP %d", resp.StatusCode)
	}
	var data openMeteoResponse
	if err := json.NewDecoder(io.LimitReader(resp.Body, 4<<20)).Decode(&data); err != nil {
		return openMeteoResponse{}, fmt.Errorf("read Open-Meteo response: %w", err)
	}
	if data.Timezone == "" {
		return data, errors.New("Open-Meteo did not return a local timezone")
	}
	return data, nil
}

func atmosphericMeasurements(data openMeteoResponse, date time.Time, recordedTime string) []Measurement {
	samples := []hourlySample{}
	dateText := DateString(date)
	targetHour := ""
	if recordedTime != "" && recordedTime != Unknown {
		targetHour = recordedTime[:2]
	}
	var selected *hourlySample
	for i, timestamp := range data.Hourly.Time {
		if len(timestamp) < 13 || timestamp[:10] != dateText {
			continue
		}
		s := hourlySample{
			temp: at(data.Hourly.Temperature, i), humidity: at(data.Hourly.Humidity, i),
			rain: at(data.Hourly.Rain, i), precipitation: at(data.Hourly.Precipitation, i),
			wind: at(data.Hourly.WindSpeed, i), soil: at(data.Hourly.SoilMoisture, i),
		}
		samples = append(samples, s)
		if targetHour != "" && timestamp[11:13] == targetHour {
			selected = &samples[len(samples)-1]
		}
	}
	expectedHours := 24
	if loc, err := time.LoadLocation(data.Timezone); err == nil {
		if dayStart, err := time.ParseInLocation(time.DateOnly, dateText, loc); err == nil {
			expectedHours = int(dayStart.AddDate(0, 0, 1).Sub(dayStart).Hours())
		}
	}
	if targetHour == "" && len(samples) == expectedHours {
		selected = &hourlySample{
			temp:          mean(samples, func(s hourlySample) *float64 { return s.temp }),
			humidity:      mean(samples, func(s hourlySample) *float64 { return s.humidity }),
			wind:          mean(samples, func(s hourlySample) *float64 { return s.wind }),
			soil:          mean(samples, func(s hourlySample) *float64 { return s.soil }),
			precipitation: sum(samples, func(s hourlySample) *float64 { return s.precipitation }),
			rain:          maximum(samples, func(s hourlySample) *float64 { return s.rain }),
		}
	}
	period := "daily mean/sum for the local recording date; sequence within that day is unknown"
	rainLabel := "Maximum hourly rainfall intensity on recording date"
	precipitationLabel := "Precipitation on recording date"
	if targetHour != "" {
		period = "hourly model value nearest the reported local recording hour"
		rainLabel = "Rainfall intensity in the reported recording hour"
		precipitationLabel = "Precipitation in the reported recording hour"
	}
	reason := "the requested recording date or hour has no hourly data"
	if targetHour == "" && len(samples) > 0 && len(samples) != expectedHours {
		reason = "the hourly data for the recording date is incomplete"
	}
	if selected != nil {
		reason = ""
	}
	out := []Measurement{
		{Key: "air_temperature", Label: "Air temperature", Value: field(selected, func(s hourlySample) *float64 { return s.temp }), Unit: "°C", Period: period, Source: "ERA5-Land", Reason: reason},
		{Key: "relative_humidity", Label: "Relative humidity", Value: field(selected, func(s hourlySample) *float64 { return s.humidity }), Unit: "%", Period: period, Source: "ERA5-Land", Reason: reason},
		{Key: "recorded_day_precipitation", Label: precipitationLabel, Value: field(selected, func(s hourlySample) *float64 { return s.precipitation }), Unit: "mm", Period: period, Source: "ERA5-Land", Reason: reason},
		{Key: "rainfall_intensity", Label: rainLabel, Value: field(selected, func(s hourlySample) *float64 { return s.rain }), Unit: "mm/h", Period: period, Source: "ERA5-Land", Reason: reason},
		{Key: "wind_speed", Label: "Wind speed", Value: field(selected, func(s hourlySample) *float64 { return s.wind }), Unit: "m/s", Period: period, Source: "ERA5-Land", Reason: reason},
		{Key: "soil_moisture_0_7cm", Label: "Soil moisture, 0–7 cm", Value: field(selected, func(s hourlySample) *float64 { return s.soil }), Unit: "m³/m³", Period: period, Source: "ERA5-Land", Reason: reason},
	}
	for i := range out {
		if out[i].Value == nil && out[i].Reason == "" {
			out[i].Reason = "the variable is unavailable for the selected period"
		}
	}
	return out
}

func (p Provider) fetchIMERG(ctx context.Context, e Eligibility, loc *time.Location, token string, start time.Time) (map[string]float64, error) {
	localStart := time.Date(start.Year(), start.Month(), start.Day(), 0, 0, 0, 0, loc).Add(-24 * time.Hour).UTC()
	localEnd := time.Date(e.Date.Year(), e.Date.Month(), e.Date.Day(), 0, 0, 0, 0, loc).Add(24 * time.Hour).UTC()
	u, err := url.Parse(p.HarmonyURL)
	if err != nil {
		return nil, errors.New("the NASA Harmony URL is invalid")
	}
	q := u.Query()
	q.Set("coords", fmt.Sprintf("POINT(%.6f %.6f)", e.Longitude, e.Latitude))
	q.Set("datetime", localStart.Format(time.RFC3339)+"/"+localEnd.Format(time.RFC3339))
	q.Set("parameter-name", imergVariable)
	q.Set("serviceId", imergServiceID)
	q.Set("f", "text/csv")
	u.RawQuery = q.Encode()
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, u.String(), nil)
	if err != nil {
		return nil, fmt.Errorf("prepare NASA GPM request: %w", err)
	}
	req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(token))
	req.Header.Set("Accept", "text/csv")
	resp, err := p.doHarmony(ctx, req, token)
	if err != nil {
		return nil, fmt.Errorf("request NASA GPM IMERG data: %w", err)
	}
	defer func() { _ = resp.Body.Close() }()
	if resp.StatusCode != http.StatusOK {
		if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
			return nil, errors.New("NASA Earthdata rejected the token; replace it in the TERRA profile")
		}
		return nil, fmt.Errorf("NASA Harmony returned HTTP %d", resp.StatusCode)
	}
	if resp.Request != nil && isEarthdataLoginHost(resp.Request.URL.Hostname()) {
		return nil, errors.New("NASA redirected the request to Earthdata Login; check the saved token in the TERRA profile")
	}
	return parseIMERGCSVResponse(resp.Body, resp.Header.Get("Content-Type"), loc)
}

func (p Provider) doHarmony(ctx context.Context, req *http.Request, token string) (*http.Response, error) {
	client := p.Client
	if client == nil {
		client = &http.Client{Timeout: 75 * time.Second}
	}
	jobClient := *client
	jobClient.CheckRedirect = func(*http.Request, []*http.Request) error {
		return http.ErrUseLastResponse
	}

	resp, err := jobClient.Do(req)
	if err != nil {
		return nil, err
	}
	if resp.StatusCode == http.StatusOK {
		return resp, nil
	}
	if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
		_ = resp.Body.Close()
		return nil, errors.New("NASA Earthdata rejected the token; replace it in the TERRA profile")
	}

	location := resp.Header.Get("Location")
	status := resp.StatusCode
	_ = resp.Body.Close()
	if status >= 300 && status < 400 && isEarthdataLoginLocation(req.URL, location) {
		return nil, errors.New("NASA redirected the request to Earthdata Login; check the saved token in the TERRA profile")
	}
	if status == http.StatusAccepted || (status >= 300 && status < 400 && isHarmonyJobLocation(req.URL, location)) {
		jobURL, err := sameOriginURL(req.URL, location)
		if err != nil {
			return nil, errors.New("NASA returned an invalid job status URL")
		}
		return p.pollHarmonyJob(ctx, &jobClient, client, req.URL, jobURL, token)
	}
	if status >= 300 && status < 400 {
		resultURL, err := httpsURL(req.URL, location)
		if err != nil {
			return nil, errors.New("NASA returned an invalid result URL")
		}
		return p.downloadHarmonyResult(ctx, client, req.URL, resultURL, token)
	}
	return nil, fmt.Errorf("NASA Harmony returned HTTP %d", status)
}

type harmonyJob struct {
	Status  string `json:"status"`
	Message string `json:"message"`
	Errors  []struct {
		Message string `json:"message"`
	} `json:"errors"`
	Links []struct {
		Rel   string `json:"rel"`
		Href  string `json:"href"`
		Title string `json:"title"`
	} `json:"links"`
}

func (p Provider) pollHarmonyJob(ctx context.Context, jobClient, resultClient *http.Client, serviceURL, jobURL *url.URL, token string) (*http.Response, error) {
	pollLimit := p.PollLimit
	if pollLimit <= 0 {
		pollLimit = 20
	}
	pollInterval := p.PollInterval
	if pollInterval <= 0 {
		pollInterval = time.Second
	}

	for attempt := 0; attempt < pollLimit; attempt++ {
		if attempt > 0 {
			timer := time.NewTimer(pollInterval)
			select {
			case <-ctx.Done():
				timer.Stop()
				return nil, ctx.Err()
			case <-timer.C:
			}
		}

		poll, err := http.NewRequestWithContext(ctx, http.MethodGet, jobURL.String(), nil)
		if err != nil {
			return nil, fmt.Errorf("prepare NASA job status request: %w", err)
		}
		poll.Header.Set("Authorization", "Bearer "+strings.TrimSpace(token))
		poll.Header.Set("Accept", "application/json")
		resp, err := jobClient.Do(poll)
		if err != nil {
			return nil, fmt.Errorf("check NASA IMERG job status: %w", err)
		}
		if resp.StatusCode == http.StatusUnauthorized || resp.StatusCode == http.StatusForbidden {
			_ = resp.Body.Close()
			return nil, errors.New("NASA Earthdata rejected the token; replace it in the TERRA profile")
		}
		if resp.StatusCode >= 300 && resp.StatusCode < 400 {
			location := resp.Header.Get("Location")
			_ = resp.Body.Close()
			if isEarthdataLoginLocation(serviceURL, location) {
				return nil, errors.New("NASA redirected the request to Earthdata Login; check the saved token in the TERRA profile")
			}
			resultURL, err := httpsURL(jobURL, location)
			if err != nil {
				return nil, errors.New("NASA returned an invalid result URL")
			}
			return p.downloadHarmonyResult(ctx, resultClient, serviceURL, resultURL, token)
		}
		if resp.StatusCode != http.StatusOK {
			_ = resp.Body.Close()
			return nil, fmt.Errorf("NASA job status returned HTTP %d", resp.StatusCode)
		}

		var job harmonyJob
		decodeErr := json.NewDecoder(io.LimitReader(resp.Body, 1<<20)).Decode(&job)
		_ = resp.Body.Close()
		if decodeErr != nil {
			return nil, fmt.Errorf("read NASA IMERG job status: %w", decodeErr)
		}
		switch job.Status {
		case "successful":
			resultURL, err := harmonyJobResultURL(jobURL, job)
			if err != nil {
				return nil, err
			}
			return p.downloadHarmonyResult(ctx, resultClient, serviceURL, resultURL, token)
		case "accepted", "running", "running_with_errors":
			continue
		case "failed", "complete_with_errors", "canceled", "paused", "previewing":
			reason := job.Message
			if reason == "" && len(job.Errors) > 0 {
				reason = job.Errors[0].Message
			}
			if reason != "" {
				return nil, fmt.Errorf("NASA IMERG job %s: %s", job.Status, reason)
			}
			return nil, fmt.Errorf("NASA IMERG job ended with status %s", job.Status)
		default:
			return nil, fmt.Errorf("NASA returned an unknown IMERG job status %q", job.Status)
		}
	}
	return nil, errors.New("NASA IMERG job did not finish before the wait limit")
}

func harmonyJobResultURL(serviceURL *url.URL, job harmonyJob) (*url.URL, error) {
	var result string
	for _, link := range job.Links {
		if link.Rel == "data" || link.Rel == "" && strings.HasSuffix(strings.ToLower(link.Title), ".csv") {
			if result != "" {
				return nil, errors.New("NASA IMERG job returned more than one data file")
			}
			result = link.Href
		}
	}
	if result == "" {
		return nil, errors.New("NASA IMERG job completed without a data file")
	}
	resultURL, err := httpsURL(serviceURL, result)
	if err != nil {
		return nil, errors.New("NASA IMERG job returned an invalid data URL")
	}
	return resultURL, nil
}

func (p Provider) downloadHarmonyResult(ctx context.Context, client *http.Client, serviceURL, resultURL *url.URL, token string) (*http.Response, error) {
	req, err := http.NewRequestWithContext(ctx, http.MethodGet, resultURL.String(), nil)
	if err != nil {
		return nil, fmt.Errorf("prepare NASA IMERG result request: %w", err)
	}
	req.Header.Set("Accept", "text/csv")
	if resultURL.Host == serviceURL.Host {
		req.Header.Set("Authorization", "Bearer "+strings.TrimSpace(token))
	}
	resp, err := client.Do(req)
	if err != nil {
		return nil, fmt.Errorf("download NASA IMERG result: %w", err)
	}
	if resp.Request != nil && isEarthdataLoginHost(resp.Request.URL.Hostname()) {
		_ = resp.Body.Close()
		return nil, errors.New("NASA redirected the request to Earthdata Login; check the saved token in the TERRA profile")
	}
	return resp, nil
}

func sameOriginURL(base *url.URL, raw string) (*url.URL, error) {
	if strings.TrimSpace(raw) == "" {
		return nil, errors.New("URL is empty")
	}
	target, err := base.Parse(raw)
	if err != nil || target.Scheme != "https" || target.Host != base.Host || target.User != nil {
		return nil, errors.New("URL is not on the authenticated NASA Harmony origin")
	}
	return target, nil
}

func httpsURL(base *url.URL, raw string) (*url.URL, error) {
	if strings.TrimSpace(raw) == "" {
		return nil, errors.New("URL is empty")
	}
	target, err := base.Parse(raw)
	if err != nil || target.Scheme != "https" || target.Host == "" || target.User != nil {
		return nil, errors.New("URL is not a valid HTTPS result URL")
	}
	return target, nil
}

func isHarmonyJobLocation(base *url.URL, raw string) bool {
	target, err := sameOriginURL(base, raw)
	return err == nil && strings.Contains(target.Path, "/jobs/")
}

func isEarthdataLoginLocation(base *url.URL, raw string) bool {
	target, err := base.Parse(raw)
	return err == nil && isEarthdataLoginHost(target.Hostname())
}

func isEarthdataLoginHost(host string) bool {
	return host == "urs.earthdata.nasa.gov" || strings.HasSuffix(host, ".urs.earthdata.nasa.gov")
}

func parseIMERGCSVResponse(body io.Reader, contentType string, loc *time.Location) (map[string]float64, error) {
	data, err := io.ReadAll(io.LimitReader(body, (16<<20)+1))
	if err != nil {
		return nil, fmt.Errorf("read NASA IMERG response: %w", err)
	}
	if len(data) > 16<<20 {
		return nil, errors.New("NASA IMERG response exceeded the 16 MiB limit")
	}

	mediaType, _, _ := mime.ParseMediaType(contentType)
	trimmed := bytes.TrimSpace(data)
	if mediaType == "application/json" || strings.HasSuffix(mediaType, "+json") ||
		len(trimmed) > 0 && (trimmed[0] == '{' || trimmed[0] == '[') {
		return nil, errors.New("read NASA IMERG CSV: NASA returned JSON instead of the requested CSV")
	}
	if mediaType == "text/html" || mediaType == "application/xhtml+xml" ||
		len(trimmed) > 0 && bytes.HasPrefix(bytes.ToLower(trimmed), []byte("<!doctype html")) {
		return nil, errors.New("read NASA IMERG CSV: NASA returned an HTML page instead of the requested CSV")
	}

	daily, err := parseIMERGCSV(bytes.NewReader(data), loc)
	if err != nil {
		if mediaType != "" && mediaType != "text/csv" && mediaType != "application/csv" && mediaType != "text/plain" && mediaType != "application/octet-stream" {
			return nil, fmt.Errorf("read NASA IMERG CSV: NASA returned Content-Type %q instead of CSV: %w", mediaType, err)
		}
		return nil, err
	}
	return daily, nil
}

func parseIMERGCSV(r io.Reader, loc *time.Location) (map[string]float64, error) {
	reader := csv.NewReader(r)
	reader.FieldsPerRecord = -1
	records, err := reader.ReadAll()
	if err != nil {
		return nil, fmt.Errorf("read NASA IMERG CSV: %w", err)
	}
	headerAt, timeAt, valueAt := -1, -1, -1
	for rowIndex, row := range records {
		timeCol, valueCol := -1, -1
		for i, col := range row {
			name := strings.ToLower(strings.TrimSpace(col))
			if strings.Contains(name, "time") || strings.Contains(name, "date") {
				timeCol = i
			}
			if strings.Contains(name, "precipitation") || name == "value" {
				valueCol = i
			}
		}
		if timeCol >= 0 && valueCol >= 0 {
			headerAt, timeAt, valueAt = rowIndex, timeCol, valueCol
			break
		}
	}
	if headerAt < 0 {
		return nil, errors.New("NASA IMERG response did not contain timestamp and precipitation columns")
	}
	daily := map[string]float64{}
	counts := map[string]int{}
	for _, row := range records[headerAt+1:] {
		if len(row) <= timeAt || len(row) <= valueAt {
			continue
		}
		at, err := parseTimestamp(row[timeAt], loc)
		if err != nil {
			continue
		}
		value, ok := ParseFloat(row[valueAt])
		if !ok || value < 0 {
			continue
		}
		day := DateString(at)
		daily[day] += value / 2
		counts[day]++
	}
	if len(daily) == 0 {
		return nil, errors.New("NASA IMERG returned no usable precipitation samples")
	}
	for day, count := range counts {
		start, err := time.ParseInLocation(time.DateOnly, day, loc)
		if err != nil {
			delete(daily, day)
			continue
		}
		expected := int(start.AddDate(0, 0, 1).Sub(start).Minutes() / 30)
		if count != expected {
			delete(daily, day)
		}
	}
	if len(daily) == 0 {
		return nil, errors.New("NASA IMERG did not return complete local calendar days of 30-minute samples")
	}
	return daily, nil
}

func parseTimestamp(value string, loc *time.Location) (time.Time, error) {
	if t, err := time.Parse(time.RFC3339Nano, value); err == nil {
		return t.In(loc), nil
	}
	if t, err := time.ParseInLocation("2006-01-02 15:04:05", value, loc); err == nil {
		return t, nil
	}
	if t, err := time.ParseInLocation("2006-01-02T15:04", value, loc); err == nil {
		return t, nil
	}
	return time.Time{}, errors.New("unsupported IMERG timestamp")
}

func at(values []*float64, i int) *float64 {
	if i >= len(values) || values[i] == nil || math.IsNaN(*values[i]) || math.IsInf(*values[i], 0) {
		return nil
	}
	value := *values[i]
	return &value
}

func field(s *hourlySample, pick func(hourlySample) *float64) *float64 {
	if s == nil {
		return nil
	}
	return pick(*s)
}

func mean[T any](items []T, get func(T) *float64) *float64 {
	var total float64
	var count int
	for _, item := range items {
		value := get(item)
		if value == nil {
			return nil
		}
		total += *value
		count++
	}
	if count == 0 {
		return nil
	}
	result := total / float64(count)
	return &result
}

func sum[T any](items []T, get func(T) *float64) *float64 {
	var total float64
	var count int
	for _, item := range items {
		value := get(item)
		if value == nil {
			return nil
		}
		total += *value
		count++
	}
	if count == 0 {
		return nil
	}
	return &total
}

func maximum[T any](items []T, get func(T) *float64) *float64 {
	var result float64
	var found bool
	for _, item := range items {
		value := get(item)
		if value == nil {
			return nil
		}
		if !found || *value > result {
			result, found = *value, true
		}
	}
	if !found {
		return nil
	}
	return &result
}
