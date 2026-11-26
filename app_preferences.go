package main

import (
	"encoding/json"
	"fmt"
	"os"
	"path/filepath"
)

// The themes of the interface. TERRA's is the default: the application
// follows TERRA's design system, and Frosted is a choice laid over it.
const (
	ThemeTERRA   = "terra"
	ThemeFrosted = "frosted"
)

// preferences are the reader's own choices, kept beside the recent list
// rather than in a project, since they belong to the person, not the data.
type preferences struct {
	Theme string `json:"theme"`
}

func preferencesFile() (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, appFolder, "preferences.json"), nil
}

func readPreferences() preferences {
	p := preferences{Theme: ThemeTERRA}
	path, err := preferencesFile()
	if err != nil {
		return p
	}
	b, err := os.ReadFile(path)
	if err != nil || json.Unmarshal(b, &p) != nil || (p.Theme != ThemeTERRA && p.Theme != ThemeFrosted) {
		return preferences{Theme: ThemeTERRA}
	}
	return p
}

// Theme is the interface's theme: ThemeTERRA unless another was chosen.
func (a *App) Theme() string { return readPreferences().Theme }

// SetTheme keeps the interface's theme for the next start.
func (a *App) SetTheme(theme string) error {
	if theme != ThemeTERRA && theme != ThemeFrosted {
		return fmt.Errorf("%q is not a theme of the application", theme)
	}
	path, err := preferencesFile()
	if err != nil {
		return fmt.Errorf("keep the theme: %w", err)
	}
	p := readPreferences()
	p.Theme = theme
	b, _ := json.MarshalIndent(p, "", "  ")
	if err := os.MkdirAll(filepath.Dir(path), 0o755); err != nil {
		return fmt.Errorf("keep the theme: %w", err)
	}
	if err := os.WriteFile(path, b, 0o644); err != nil {
		return fmt.Errorf("keep the theme: %w", err)
	}
	return nil
}
