package main

import (
	"os"
	"path/filepath"
	"testing"
)

func TestTheReferenceFilesAreFoundWhereTERRAUnicefKeepsThem(t *testing.T) {
	dir := t.TempDir()
	touch := func(rel string) {
		path := filepath.Join(dir, filepath.FromSlash(rel))
		if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(path, []byte("x"), 0o644); err != nil {
			t.Fatal(err)
		}
	}
	a := NewApp()
	if _, err := a.FindUnicefFiles(dir); err == nil {
		t.Fatal("an empty folder was taken as TERRA-unicef")
	}
	touch(unicefRoad)
	touch(unicefBoundaries)
	touch(unicefReserveDir + "/reserve_2026_11_18.csv")
	f, err := a.FindUnicefFiles(dir)
	if err != nil {
		t.Fatal(err)
	}
	if f.ReservePath != filepath.Join(dir, "results/tables/data_use/reserve_2026_11_18.csv") ||
		f.ExportDir != filepath.Join(dir, "results/reading/video_frames") {
		t.Fatalf("found = %+v", f)
	}
	// With two lists, which one holds is not guessed.
	touch(unicefReserveDir + "/reserve_2026_12_01.csv")
	if f, err := a.FindUnicefFiles(dir); err != nil || f.ReservePath != "" || f.RoadPath == "" {
		t.Fatalf("two lists: %+v, %v", f, err)
	}
}
