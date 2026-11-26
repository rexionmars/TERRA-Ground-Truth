package videoframe

import (
	"fmt"
	"strconv"
)

/*
The years held out for the test, and what was already seen of them, as
TERRA-unicef's protocol/PROTOCOL.md records them:

  - 2026-11-19, item E1-A: fitting on 2016–2022, test on 2023–2026, with the
    weeks of 2024–2025 of the 50 km stretches starting at road km 2,500,
    2,550, 2,600 and 2,650 left out of the test, because they were read that
    day.
  - 2026-11-19 and 2026-11-20: three YouTube videos of the BR-230 near
    Uruará, recorded in 2026, watched by the researcher and used as
    qualitative evidence, out of the test.

A frame is flagged unless one of these says it is out of the test. When the
recording date or the road km is not known, the frame is flagged: the warning
is shown once too often rather than once too few.
*/
const (
	TestFirstYear = 2023
	TestLastYear  = 2026

	SeenFirstYear = 2024
	SeenLastYear  = 2025
	SeenFromKm    = 2500.0
	SeenToKm      = 2700.0
)

// SeenVideos are the keys (see VideoKey) of the 2026 videos already seen.
var SeenVideos = []string{
	"youtube:0uHGGFTJsqw", // Uruará towards Placas, local km 223, recorded 2026-09-14
	"youtube:eEpudFQD1PQ", // Uruará towards Medicilândia, local km 147, recorded 2026-04-16
	"youtube:kYfzhJ0JPuU", // Uruará towards Medicilândia, local km 145, recorded 2026-04-15
}

// TestPeriod says whether a frame belongs to the years held out for the
// test, and why.
type TestPeriod struct {
	InTest bool   `json:"in_test"`
	Reason string `json:"reason"`
}

// TestRules is what an export says about the rule its flags came from.
type TestRules struct {
	TestYears  [2]int     `json:"test_years"`
	SeenYears  [2]int     `json:"seen_years"`
	SeenRoadKm [2]float64 `json:"seen_road_km"`
	CorridorKm float64    `json:"corridor_km"`
	SeenVideos []string   `json:"seen_videos"`
	Source     string     `json:"source"`
}

// Rules returns the rule as constants, for an export's sidecar.
func Rules() TestRules {
	return TestRules{
		TestYears:  [2]int{TestFirstYear, TestLastYear},
		SeenYears:  [2]int{SeenFirstYear, SeenLastYear},
		SeenRoadKm: [2]float64{SeenFromKm, SeenToKm},
		CorridorKm: CorridorKm,
		SeenVideos: SeenVideos,
		Source:     "TERRA-unicef protocol/PROTOCOL.md, decisions of 2026-11-19 (item E1-A, videos 1 and 2) and the third video of 2026-11-20",
	}
}

func year(d string) (int, bool) {
	if d == Unknown || len(d) < 4 {
		return 0, false
	}
	y, err := strconv.Atoi(d[:4])
	return y, err == nil
}

// FrameTestPeriod applies the rule to a frame: its recording date, its
// video's publication date and key, and its road km and distance from the
// road when it has a position.
func FrameTestPeriod(recorded, published, videoKey string, roadKm, roadDistanceKm *float64) TestPeriod {
	years := fmt.Sprintf("%d\u2013%d", TestFirstYear, TestLastYear)
	for _, k := range SeenVideos {
		if k == videoKey {
			return TestPeriod{false, "one of the three 2026 videos already seen, out of the test"}
		}
	}
	y, ok := year(recorded)
	if !ok {
		py, pok := year(published)
		switch {
		case pok && py < TestFirstYear:
			return TestPeriod{false, fmt.Sprintf("recording date unknown, published in %d, before the test years %s", py, years)}
		case pok:
			return TestPeriod{true, fmt.Sprintf("recording date unknown and published in %d: it may have been recorded in a test year (%s)", py, years)}
		default:
			return TestPeriod{true, fmt.Sprintf("recording and publication dates unknown: it may have been recorded in a test year (%s)", years)}
		}
	}
	if y < TestFirstYear {
		return TestPeriod{false, fmt.Sprintf("recorded in %d, before the test years %s", y, years)}
	}
	if y > TestLastYear {
		return TestPeriod{false, fmt.Sprintf("recorded in %d, after the test years %s", y, years)}
	}
	if y >= SeenFirstYear && y <= SeenLastYear && roadKm != nil && roadDistanceKm != nil &&
		*roadDistanceKm <= CorridorKm && *roadKm >= SeenFromKm && *roadKm < SeenToKm {
		return TestPeriod{false, fmt.Sprintf("recorded in %d at road km %.0f, in the weeks of %d\u2013%d of road km %.0f\u2013%.0f already out of the test",
			y, *roadKm, SeenFirstYear, SeenLastYear, SeenFromKm, SeenToKm)}
	}
	return TestPeriod{true, fmt.Sprintf("recorded in %d, one of the test years %s", y, years)}
}
