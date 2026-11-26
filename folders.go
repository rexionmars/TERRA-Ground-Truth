package main

import (
	"errors"
	"fmt"
	"io/fs"
	"os"
	"path/filepath"
	"runtime"
)

/*
bundleID is the CFBundleIdentifier in build/darwin/Info.plist and
Info.dev.plist; formerBundleID is the one before it. The system web view keeps
the page's storage (the theme, the basemap, the zoom, the last record) in a
folder named after the identifier, so that folder is moved with the others.
*/
const (
	bundleID       = "com.wails.terra-ground-truth"
	formerBundleID = "com.wails.terra-point-check"
)

/*
moveFormerFolders moves what the application kept under its former name and
identifier to the current ones: the configuration folder (preferences and the
recent list), the cache folder (blurred frames), and on macOS the log folder
and the web view's storage. It runs before the window is made, because the web
view opens its storage when it starts. A folder under the current name is
never replaced: once one exists, the former one is left where it is. Each
failure is returned and the others still run, since a folder that could not be
moved only means the application starts without what it held.
*/
func moveFormerFolders() []error {
	type move struct{ parent, from, to string }
	var moves []move
	if dir, err := os.UserConfigDir(); err == nil {
		moves = append(moves, move{dir, formerAppFolder, appFolder})
	}
	if dir, err := os.UserCacheDir(); err == nil {
		moves = append(moves, move{dir, formerAppFolder, appFolder})
	}
	if runtime.GOOS == "darwin" {
		if home, err := os.UserHomeDir(); err == nil {
			lib := filepath.Join(home, "Library")
			moves = append(moves,
				move{filepath.Join(lib, "Logs"), formerAppFolder, appFolder},
				move{filepath.Join(lib, "WebKit"), formerBundleID, bundleID})
		}
	}
	var errs []error
	for _, m := range moves {
		if err := moveFolder(m.parent, m.from, m.to); err != nil {
			errs = append(errs, err)
		}
	}
	return errs
}

// moveFolder renames parent/from to parent/to when from exists and to does
// not. Neither existing, or both, is not an error.
func moveFolder(parent, from, to string) error {
	src, dst := filepath.Join(parent, from), filepath.Join(parent, to)
	if _, err := os.Lstat(dst); err == nil {
		return nil
	} else if !errors.Is(err, fs.ErrNotExist) {
		return fmt.Errorf("move %s to %s: %w", src, dst, err)
	}
	if _, err := os.Lstat(src); errors.Is(err, fs.ErrNotExist) {
		return nil
	} else if err != nil {
		return fmt.Errorf("move %s to %s: %w", src, dst, err)
	}
	if err := os.Rename(src, dst); err != nil {
		return fmt.Errorf("move %s to %s: %w", src, dst, err)
	}
	return nil
}
