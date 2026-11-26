package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestTheAppStartsOnTheProjectOpenedLast(t *testing.T) {
	last, older, gone := t.TempDir(), t.TempDir(), filepath.Join(t.TempDir(), "moved")
	for _, dir := range []string{last, older} {
		if err := os.WriteFile(filepath.Join(dir, "annotations.sqlite"), []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	recent := []RecentProject{{Dir: last}, {Dir: older}}
	if got := startupProject(nil, recent); got != last {
		t.Fatalf("started on %q, want the project opened last", got)
	}
	if got := startupProject([]string{older}, recent); got != older {
		t.Fatalf("a folder given as argument was not opened: %q", got)
	}
	// A project moved away leaves the start screen, which says so.
	if got := startupProject(nil, []RecentProject{{Dir: gone}, {Dir: older}}); got != "" {
		t.Fatalf("started on %q instead of the start screen", got)
	}
	if got := startupProject(nil, nil); got != "" {
		t.Fatalf("started on %q with no project opened before", got)
	}
}
