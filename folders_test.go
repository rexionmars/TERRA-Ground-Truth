package main

import (
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"testing"
)

func TestTheFolderUnderTheFormerNameMovesToTheCurrentNameWithWhatItHolds(t *testing.T) {
	parent := t.TempDir()
	if err := os.MkdirAll(filepath.Join(parent, formerAppFolder), 0o755); err != nil {
		t.Fatal(err)
	}
	if err := os.WriteFile(filepath.Join(parent, formerAppFolder, "recent.json"), []byte(`[{"path":"/p"}]`), 0o644); err != nil {
		t.Fatal(err)
	}

	if err := moveFolder(parent, formerAppFolder, appFolder); err != nil {
		t.Fatalf("moveFolder: %v", err)
	}

	b, err := os.ReadFile(filepath.Join(parent, appFolder, "recent.json"))
	if err != nil || string(b) != `[{"path":"/p"}]` {
		t.Fatalf("recent.json under the current name = %q, %v", b, err)
	}
	if _, err := os.Lstat(filepath.Join(parent, formerAppFolder)); !errors.Is(err, fs.ErrNotExist) {
		t.Fatalf("the former folder is still there: %v", err)
	}
}

func TestAFolderUnderTheCurrentNameIsNeverReplacedByTheFormerOne(t *testing.T) {
	parent := t.TempDir()
	for name, body := range map[string]string{formerAppFolder: "former", appFolder: "current"} {
		if err := os.MkdirAll(filepath.Join(parent, name), 0o755); err != nil {
			t.Fatal(err)
		}
		if err := os.WriteFile(filepath.Join(parent, name, "preferences.json"), []byte(body), 0o644); err != nil {
			t.Fatal(err)
		}
	}

	if err := moveFolder(parent, formerAppFolder, appFolder); err != nil {
		t.Fatalf("moveFolder: %v", err)
	}

	for name, want := range map[string]string{formerAppFolder: "former", appFolder: "current"} {
		b, err := os.ReadFile(filepath.Join(parent, name, "preferences.json"))
		if err != nil || string(b) != want {
			t.Fatalf("%s/preferences.json = %q, %v; want %q", name, b, err, want)
		}
	}
}

func TestWithoutAFormerFolderNothingIsMadeUnderTheCurrentName(t *testing.T) {
	parent := t.TempDir()

	if err := moveFolder(parent, formerBundleID, bundleID); err != nil {
		t.Fatalf("moveFolder: %v", err)
	}

	if _, err := os.Lstat(filepath.Join(parent, bundleID)); !errors.Is(err, fs.ErrNotExist) {
		t.Fatalf("a folder was made under the current name: %v", err)
	}
}
