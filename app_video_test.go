package main

import (
	"encoding/base64"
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

func TestABlurredFrameIsKeptOutsideTheProjectUnderANewName(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("XDG_CACHE_HOME", "")
	png := "\x89PNG\r\n\x1a\n" + "rest of the file"
	url := "data:image/png;base64," + base64.StdEncoding.EncodeToString([]byte(png))
	a := NewApp()
	first, err := a.SaveBlurredImage(url)
	if err != nil {
		t.Fatal(err)
	}
	second, err := a.SaveBlurredImage(url)
	if err != nil || second == first {
		t.Fatalf("a second blurred frame reused the name %q: %v", second, err)
	}
	if b, err := os.ReadFile(first); err != nil || string(b) != png {
		t.Fatalf("the kept file is not the frame sent: %v", err)
	}
	for _, bad := range []string{"data:image/jpeg;base64,AAAA", "data:image/png;base64,not base64!",
		"data:image/png;base64," + base64.StdEncoding.EncodeToString([]byte("GIF89a"))} {
		if _, err := a.SaveBlurredImage(bad); err == nil {
			t.Errorf("%.30q was kept as a blurred frame", bad)
		}
	}
}
