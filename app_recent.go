package main

import (
	"encoding/json"
	"errors"
	"io/fs"
	"os"
	"path/filepath"
	"time"
)

// RecentProject is one entry of the start screen's list.
type RecentProject struct {
	Dir      string `json:"dir"`
	Name     string `json:"name"`
	OpenedAt string `json:"opened_at"`
	// Account is the id of the TERRA account the project was opened under,
	// or "" for one opened with nobody signed in.
	Account string `json:"account,omitempty"`
	// Exists is false when the folder no longer holds the project.
	Exists bool `json:"exists"`
}

const maxRecent = 12

/*
appFolder names the application's folders under the user's configuration,
cache and log folders. Folders under formerAppFolder, the name before it
(TERRA Point Check), are moved to appFolder when the application starts
(folders.go). legacyAppFolder is an older name (TERRA Notation): its recent
list is read until the first project opened writes one of its own.
*/
const (
	appFolder       = "TERRA-Ground-Truth"
	formerAppFolder = "TERRA-Point-Check"
	legacyAppFolder = "TERRA-Notation"
)

func recentFileIn(folder string) (string, error) {
	dir, err := os.UserConfigDir()
	if err != nil {
		return "", err
	}
	return filepath.Join(dir, folder, "recent.json"), nil
}

func recentFile() (string, error) { return recentFileIn(appFolder) }

func readRecent() []RecentProject {
	path, err := recentFile()
	if err != nil {
		return nil
	}
	b, err := os.ReadFile(path)
	if errors.Is(err, fs.ErrNotExist) {
		if legacy, lerr := recentFileIn(legacyAppFolder); lerr == nil {
			b, err = os.ReadFile(legacy)
		}
	}
	if err != nil {
		return nil
	}
	var out []RecentProject
	if json.Unmarshal(b, &out) != nil {
		return nil
	}
	return out
}

/*
rememberProject puts a project at the top of the projects of the account
(account, or "" with nobody signed in). The list is a convenience: failing to
write it loses nothing the project holds, so its errors are not reported.
*/
func rememberProject(dir, name, account string) {
	path, err := recentFile()
	if err != nil {
		return
	}
	list := withProject(readRecent(), dir, name, account, time.Now())
	b, err := json.MarshalIndent(list, "", "  ")
	if err != nil {
		return
	}
	if os.MkdirAll(filepath.Dir(path), 0o755) == nil {
		_ = os.WriteFile(path, b, 0o644)
	}
}

/*
withProject returns the list with the project at the top of the account's
projects. One file holds every account's projects and those opened with nobody
signed in; each entry belongs to one of them. The ones opened with nobody signed
in are kept to maxRecent. An account's are all kept, since they are the
projects its profile counts the saves of.
*/
func withProject(list []RecentProject, dir, name, account string, now time.Time) []RecentProject {
	out := []RecentProject{{Dir: dir, Name: name, OpenedAt: now.UTC().Format(time.RFC3339), Account: account}}
	guests := 0
	if account == "" {
		guests = 1
	}
	for _, r := range list {
		if r.Dir == dir && r.Account == account {
			continue
		}
		if r.Account == "" {
			if guests >= maxRecent {
				continue
			}
			guests++
		}
		out = append(out, r)
	}
	return out
}

// projectsOf returns the projects opened under the account ("" for nobody
// signed in), most recent first.
func projectsOf(list []RecentProject, account string) []RecentProject {
	out := []RecentProject{}
	for _, r := range list {
		if r.Account == account {
			out = append(out, r)
		}
	}
	return out
}

// RecentProjects lists the projects opened most recently by whoever is
// signed in, or with nobody signed in.
func (a *App) RecentProjects() []RecentProject {
	id, _ := a.accountID()
	list := projectsOf(readRecent(), id)
	if len(list) > maxRecent {
		list = list[:maxRecent]
	}
	return withExists(list)
}
