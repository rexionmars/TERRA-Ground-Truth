package main

import (
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"time"

	account "github.com/rexionmars/TERRA-account"
	"github.com/zalando/go-keyring"

	"terra-ground-truth/internal/annotation"
)

/*
THE ACCOUNT is the one TERRA's applications share (TERRA-account): who is
signed in on this machine, with their name and pictures. It is optional. With
nobody signed in the application works as it always has, and a save records no
account identity.

Signed in, each save records the account's id and display name, the start
screen lists the account's own projects, and the profile shows the account's
answers and frames per day, counted from the history of those projects.

Each call reads the account folder again rather than keeping who was signed in,
so a sign-in or sign-out made in TERRA Earth Observation is followed here; the
page asks again when the window comes back to the front.
*/

// AccountState is who is signed in, as the page shows it.
type AccountState struct {
	// User is the account signed in, or nil when nobody is.
	User *account.User `json:"user"`
	// Problem says why the account folder could not be read, when it could
	// not. The application still works, with nobody signed in.
	Problem string `json:"problem"`
}

// ActivityDay is how many answers and frames an account saved on one day.
type ActivityDay struct {
	// Day is the local calendar date, YYYY-MM-DD.
	Day   string `json:"day"`
	Count int    `json:"count"`
}

// UnreadProject is a project of the account whose saves could not be counted.
type UnreadProject struct {
	Dir    string `json:"dir"`
	Name   string `json:"name"`
	Reason string `json:"reason"`
}

// AccountProfile is what the profile shows beside the account itself.
type AccountProfile struct {
	// Projects are the projects opened or created under the account on this
	// machine, most recent first.
	Projects []RecentProject `json:"projects"`
	// Days are the days with at least one save, from Since on.
	Days []ActivityDay `json:"days"`
	// Since is the first day the activity covers, YYYY-MM-DD.
	Since string `json:"since"`
	// Unread are the projects whose saves are missing from Days, and why.
	Unread []UnreadProject `json:"unread"`
}

// activitySpan covers the profile's grid: 53 weeks, ending today.
const activitySpan = 53 * 7 * 24 * time.Hour

// openAccounts opens the shared account folder. A folder that cannot be read
// leaves the application without accounts, and the reason is kept to show.
func (a *App) openAccounts() {
	dir, err := account.Dir()
	var st *account.Store
	if err == nil {
		st, err = account.Open(dir)
	}
	a.mu.Lock()
	defer a.mu.Unlock()
	if err != nil {
		a.accountsErr = accountMessage(err)
		return
	}
	a.accounts = st
}

func (a *App) accountStore() (*account.Store, error) {
	a.mu.Lock()
	defer a.mu.Unlock()
	if a.accounts == nil {
		if a.accountsErr != "" {
			return nil, errors.New(a.accountsErr)
		}
		return nil, errors.New("the account folder is not open")
	}
	return a.accounts, nil
}

// signedIn returns the account signed in, or nil when nobody is or the account
// folder cannot be read.
func (a *App) signedIn() (*account.User, error) {
	st, err := a.accountStore()
	if err != nil {
		return nil, err
	}
	u, err := st.Current()
	if errors.Is(err, account.ErrNotSignedIn) {
		return nil, nil
	}
	if err != nil {
		return nil, fmt.Errorf("read who is signed in: %w", err)
	}
	return u, nil
}

// accountID is the id a save records: the account signed in, or "" when
// nobody is. A folder that cannot be read counts as nobody signed in, which
// is what the page shows in that case too.
func (a *App) accountID() (string, error) {
	u, err := a.signedIn()
	if err != nil {
		if _, open := a.accountStore(); open != nil {
			return "", nil
		}
		return "", fmt.Errorf("the answer was not saved, because who is signed in could not be read: %w", err)
	}
	if u == nil {
		return "", nil
	}
	return u.ID, nil
}

// saveIdentity is the signed-in profile captured by Go for a saved revision.
// The page cannot supply or override either part of this identity.
func (a *App) saveIdentity() (id, name string, err error) {
	u, err := a.signedIn()
	if err != nil {
		return "", "", fmt.Errorf("read the TERRA profile for this save: %w", err)
	}
	if u == nil {
		return "", "", nil
	}
	name = strings.TrimSpace(u.DisplayName)
	if name == "" {
		return "", "", errors.New("set a display name in the TERRA profile before saving")
	}
	return u.ID, name, nil
}

// Account says who is signed in on this machine.
func (a *App) Account() AccountState {
	u, err := a.signedIn()
	if err != nil {
		return AccountState{Problem: err.Error()}
	}
	return AccountState{User: u}
}

// Register creates an account and signs it in, in every TERRA application.
func (a *App) Register(email, password, displayName string) (*account.User, error) {
	st, err := a.accountStore()
	if err != nil {
		return nil, err
	}
	u, err := st.Register(email, password, displayName)
	if errors.Is(err, account.ErrInvalidInput) {
		return nil, errors.New("write an email, a display name, and a password of 6 to 72 characters")
	}
	if err != nil {
		return nil, errors.New(accountMessage(err))
	}
	a.rememberOpenProject(u.ID)
	return u, nil
}

// SignIn signs an account in, in every TERRA application.
func (a *App) SignIn(email, password string) (*account.User, error) {
	st, err := a.accountStore()
	if err != nil {
		return nil, err
	}
	u, err := st.SignIn(email, password)
	if errors.Is(err, account.ErrInvalidInput) {
		return nil, errors.New("write the email and the password of the account")
	}
	if err != nil {
		return nil, errors.New(accountMessage(err))
	}
	a.rememberOpenProject(u.ID)
	return u, nil
}

// SignOut signs out of every TERRA application on this machine.
func (a *App) SignOut() error {
	st, err := a.accountStore()
	if err != nil {
		return err
	}
	if err := st.SignOut(); err != nil {
		return errors.New(accountMessage(err))
	}
	return nil
}

// SetAccountName changes the name the signed-in account is shown by.
func (a *App) SetAccountName(displayName string) (*account.User, error) {
	u, err := a.changeAccount(func(st *account.Store, id string) (*account.User, error) {
		return st.SetDisplayName(id, displayName)
	})
	if errors.Is(err, account.ErrInvalidInput) {
		return nil, errors.New("write a display name")
	}
	return u, err
}

// SetAccountPicture sets the photo, cover or badge ("photo", "cover",
// "badge") from a browser data URI.
func (a *App) SetAccountPicture(which, dataURI string) (*account.User, error) {
	p, err := pictureNamed(which)
	if err != nil {
		return nil, err
	}
	u, err := a.changeAccount(func(st *account.Store, id string) (*account.User, error) {
		return st.SetPicture(id, p, dataURI)
	})
	if errors.Is(err, account.ErrInvalidInput) {
		return nil, errors.New("the picture was not accepted: a photo is a PNG, JPEG, WebP or GIF of up to 2.5 MB, " +
			"a cover the same of up to 4 MB, and a badge may also be an SVG of up to 2 MB")
	}
	return u, err
}

const earthdataKeyringService = "TERRA Ground Truth Earthdata"

func earthdataKeyringAccount(accountID string) string {
	return "terra-account:" + accountID
}

func (a *App) earthdataToken() (string, error) {
	u, err := a.signedIn()
	if err != nil {
		return "", fmt.Errorf("read the signed-in TERRA profile: %w", err)
	}
	if u == nil {
		return "", nil
	}
	token, err := keyring.Get(earthdataKeyringService, earthdataKeyringAccount(u.ID))
	if errors.Is(err, keyring.ErrNotFound) {
		return "", nil
	}
	if err != nil {
		return "", fmt.Errorf("read the Earthdata token from the system credential store: %w", err)
	}
	return token, nil
}

// EarthdataTokenConfigured reports whether the signed-in profile has a token
// in the operating system's credential store. The token itself never leaves it.
func (a *App) EarthdataTokenConfigured() (bool, error) {
	u, err := a.signedIn()
	if err != nil {
		return false, fmt.Errorf("read the signed-in TERRA profile: %w", err)
	}
	if u == nil {
		return false, errors.New(accountMessage(account.ErrNotSignedIn))
	}
	_, err = keyring.Get(earthdataKeyringService, earthdataKeyringAccount(u.ID))
	if errors.Is(err, keyring.ErrNotFound) {
		return false, nil
	}
	if err != nil {
		return false, fmt.Errorf("read the Earthdata token from the system credential store: %w", err)
	}
	return true, nil
}

// SetEarthdataToken stores a token for the signed-in profile in the operating
// system's credential store.
func (a *App) SetEarthdataToken(token string) error {
	token = strings.TrimSpace(token)
	if token == "" || strings.ContainsAny(token, "\r\n") || len(token) > 4096 {
		return errors.New("enter a valid Earthdata user token")
	}
	u, err := a.signedIn()
	if err != nil {
		return fmt.Errorf("read the signed-in TERRA profile: %w", err)
	}
	if u == nil {
		return errors.New(accountMessage(account.ErrNotSignedIn))
	}
	if err := keyring.Set(earthdataKeyringService, earthdataKeyringAccount(u.ID), token); err != nil {
		return fmt.Errorf("save the Earthdata token in the system credential store: %w", err)
	}
	return nil
}

// ClearEarthdataToken removes the signed-in profile's token from the system
// credential store.
func (a *App) ClearEarthdataToken() error {
	u, err := a.signedIn()
	if err != nil {
		return fmt.Errorf("read the signed-in TERRA profile: %w", err)
	}
	if u == nil {
		return errors.New(accountMessage(account.ErrNotSignedIn))
	}
	err = keyring.Delete(earthdataKeyringService, earthdataKeyringAccount(u.ID))
	if errors.Is(err, keyring.ErrNotFound) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("remove the Earthdata token from the system credential store: %w", err)
	}
	return nil
}

// ClearAccountPicture removes the photo, cover or badge.
func (a *App) ClearAccountPicture(which string) (*account.User, error) {
	p, err := pictureNamed(which)
	if err != nil {
		return nil, err
	}
	return a.changeAccount(func(st *account.Store, id string) (*account.User, error) {
		return st.ClearPicture(id, p)
	})
}

func pictureNamed(which string) (account.Picture, error) {
	switch p := account.Picture(which); p {
	case account.PictureAvatar, account.PictureCover, account.PictureBadge:
		return p, nil
	}
	return "", fmt.Errorf("%q is not one of the account's pictures: photo, cover or badge", which)
}

func (a *App) changeAccount(change func(*account.Store, string) (*account.User, error)) (*account.User, error) {
	st, err := a.accountStore()
	if err != nil {
		return nil, err
	}
	u, err := a.signedIn()
	if err != nil {
		return nil, err
	}
	if u == nil {
		return nil, errors.New(accountMessage(account.ErrNotSignedIn))
	}
	changed, err := change(st, u.ID)
	if errors.Is(err, account.ErrInvalidInput) {
		// Kept as it is, for the caller to say what the input should be.
		return nil, err
	}
	if err != nil {
		return nil, errors.New(accountMessage(err))
	}
	return changed, nil
}

// AccountProfile gathers the signed-in account's projects and its answers and
// frames per day over the last 53 weeks.
func (a *App) AccountProfile() (*AccountProfile, error) {
	u, err := a.signedIn()
	if err != nil {
		return nil, err
	}
	if u == nil {
		return nil, errors.New(accountMessage(account.ErrNotSignedIn))
	}
	projects := withExists(projectsOf(readRecent(), u.ID))
	// From the start of a local day, so the first day of the grid is counted
	// whole or not at all.
	y, m, d := time.Now().Add(-activitySpan).Date()
	since := time.Date(y, m, d, 0, 0, 0, 0, time.Local)
	return activity(u.ID, projects, since, annotation.AccountSaves), nil
}

/*
activity counts an account's saves per local day across its projects. A
project that cannot be read is listed in Unread with the reason rather than
counted as a project with no saves, since the two would look the same on the
grid and only one would be true.
*/
func activity(id string, projects []RecentProject, since time.Time,
	saves func(dir, account string, since time.Time) ([]time.Time, error)) *AccountProfile {
	out := &AccountProfile{
		Projects: projects,
		Days:     []ActivityDay{},
		Since:    since.Local().Format(time.DateOnly),
		Unread:   []UnreadProject{},
	}
	perDay := map[string]int{}
	for _, p := range projects {
		if !p.Exists {
			out.Unread = append(out.Unread, UnreadProject{Dir: p.Dir, Name: p.Name,
				Reason: "the folder no longer holds the project"})
			continue
		}
		times, err := saves(p.Dir, id, since)
		if err != nil {
			out.Unread = append(out.Unread, UnreadProject{Dir: p.Dir, Name: p.Name, Reason: err.Error()})
			continue
		}
		for _, t := range times {
			perDay[t.Local().Format(time.DateOnly)]++
		}
	}
	for day, n := range perDay {
		out.Days = append(out.Days, ActivityDay{Day: day, Count: n})
	}
	return out
}

// withExists marks each project whose folder still holds it.
func withExists(list []RecentProject) []RecentProject {
	for i := range list {
		_, err := os.Stat(filepath.Join(list[i].Dir, annotation.DBFile))
		list[i].Exists = err == nil
	}
	return list
}

// rememberOpenProject puts the open project in the list of the account just
// signed in, so it is among that account's projects from now on.
func (a *App) rememberOpenProject(accountID string) {
	p, _, err := a.open()
	if err != nil {
		return
	}
	info, err := p.Info()
	if err != nil {
		return
	}
	rememberProject(info.Dir, info.Name, accountID)
}

// accountMessage says what went wrong with the account, and what to do.
func accountMessage(err error) string {
	switch {
	case errors.Is(err, account.ErrEmailTaken):
		return "that email already has an account; sign in with it, or register another email"
	case errors.Is(err, account.ErrInvalidCredentials):
		return "the email or the password is not right"
	case errors.Is(err, account.ErrNotSignedIn):
		return "nobody is signed in; sign in first"
	case errors.Is(err, account.ErrNewerFormat):
		return "the account folder was written by a newer TERRA application; update TERRA Ground Truth to use it"
	}
	return err.Error()
}
