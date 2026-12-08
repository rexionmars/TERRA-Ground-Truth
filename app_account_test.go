package main

import (
	"errors"
	"fmt"
	"testing"
	"time"

	account "github.com/rexionmars/TERRA-account"
	"github.com/zalando/go-keyring"
)

func TestAProjectIsListedUnderTheAccountItWasOpenedUnder(t *testing.T) {
	now := time.Date(2026, 11, 26, 12, 0, 0, 0, time.UTC)
	var list []RecentProject
	list = withProject(list, "/p/shared", "Shared", "", now)
	list = withProject(list, "/p/ana", "Ana's", "account-ana", now.Add(time.Minute))
	list = withProject(list, "/p/shared", "Shared", "account-ana", now.Add(2*time.Minute))
	list = withProject(list, "/p/bruno", "Bruno's", "account-bruno", now.Add(3*time.Minute))

	dirs := func(l []RecentProject) []string {
		out := []string{}
		for _, r := range l {
			out = append(out, r.Dir)
		}
		return out
	}
	if got := fmt.Sprint(dirs(projectsOf(list, "account-ana"))); got != "[/p/shared /p/ana]" {
		t.Fatalf("account-ana's projects = %s, want the shared one first, then its own", got)
	}
	if got := fmt.Sprint(dirs(projectsOf(list, ""))); got != "[/p/shared]" {
		t.Fatalf("projects with nobody signed in = %s", got)
	}
	if got := fmt.Sprint(dirs(projectsOf(list, "account-bruno"))); got != "[/p/bruno]" {
		t.Fatalf("account-bruno's projects = %s", got)
	}
}

func TestReopeningAProjectMovesItToTheTopOfItsAccountsListOnly(t *testing.T) {
	now := time.Date(2026, 11, 26, 12, 0, 0, 0, time.UTC)
	var list []RecentProject
	list = withProject(list, "/p/one", "One", "account-ana", now)
	list = withProject(list, "/p/two", "Two", "account-ana", now)
	list = withProject(list, "/p/one", "One", "", now)
	list = withProject(list, "/p/one", "One", "account-ana", now)
	ana := projectsOf(list, "account-ana")
	if len(ana) != 2 || ana[0].Dir != "/p/one" || ana[1].Dir != "/p/two" {
		t.Fatalf("account-ana's projects = %+v", ana)
	}
	if nobody := projectsOf(list, ""); len(nobody) != 1 {
		t.Fatalf("projects with nobody signed in = %+v, want the one opened so", nobody)
	}
}

func TestProjectsOpenedWithNobodySignedInAreKeptToTwelveAndAnAccountsAreAllKept(t *testing.T) {
	now := time.Date(2026, 11, 26, 12, 0, 0, 0, time.UTC)
	var list []RecentProject
	for i := range 20 {
		list = withProject(list, fmt.Sprintf("/p/guest-%d", i), "g", "", now)
		list = withProject(list, fmt.Sprintf("/p/ana-%d", i), "a", "account-ana", now)
	}
	if n := len(projectsOf(list, "")); n != maxRecent {
		t.Fatalf("%d projects kept with nobody signed in, want %d", n, maxRecent)
	}
	if n := len(projectsOf(list, "account-ana")); n != 20 {
		t.Fatalf("%d of the account's projects kept, want all 20, which its profile counts", n)
	}
}

func TestSavesAreCountedOnTheLocalDayTheyWereMade(t *testing.T) {
	late := time.Date(2026, 11, 25, 23, 30, 0, 0, time.Local)
	next := late.Add(time.Hour)
	saves := func(dir, id string, _ time.Time) ([]time.Time, error) {
		if id != "account-ana" {
			return nil, fmt.Errorf("asked for %s", id)
		}
		return []time.Time{late.UTC(), late.UTC(), next.UTC()}, nil
	}
	got := activity("account-ana", []RecentProject{{Dir: "/p/one", Exists: true}}, late.Add(-time.Hour), saves)
	perDay := map[string]int{}
	for _, d := range got.Days {
		perDay[d.Day] = d.Count
	}
	if perDay["2026-11-25"] != 2 || perDay["2026-11-26"] != 1 || len(perDay) != 2 {
		t.Fatalf("days = %+v, want 2 on the 25th and 1 on the 26th, local time", got.Days)
	}
}

func TestAProjectWhoseSavesCannotBeReadIsListedWithTheReasonRatherThanCountedAsNone(t *testing.T) {
	saves := func(dir, _ string, _ time.Time) ([]time.Time, error) {
		if dir == "/p/locked" {
			return nil, errors.New("database is locked")
		}
		return []time.Time{time.Now()}, nil
	}
	projects := []RecentProject{
		{Dir: "/p/read", Name: "Read", Exists: true},
		{Dir: "/p/locked", Name: "Locked", Exists: true},
		{Dir: "/p/moved", Name: "Moved", Exists: false},
	}
	got := activity("account-ana", projects, time.Now().Add(-time.Hour), saves)
	if len(got.Days) != 1 || got.Days[0].Count != 1 {
		t.Fatalf("days = %+v, want the one save of the project that was read", got.Days)
	}
	reasons := map[string]string{}
	for _, u := range got.Unread {
		reasons[u.Dir] = u.Reason
	}
	if reasons["/p/locked"] != "database is locked" || reasons["/p/moved"] == "" || len(reasons) != 2 {
		t.Fatalf("unread = %+v, want the locked and the moved project with their reasons", got.Unread)
	}
}

func TestASaveRecordsTheAccountOnlyWhenSomeoneIsSignedIn(t *testing.T) {
	st, err := account.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close() })
	a := &App{accounts: st}
	if id, err := a.accountID(); err != nil || id != "" {
		t.Fatalf("accountID with nobody signed in = %q, %v", id, err)
	}
	if id, name, err := a.saveIdentity(); err != nil || id != "" || name != "" {
		t.Fatalf("saveIdentity without a TERRA account = %q, %q, %v; want an empty identity", id, name, err)
	}
	u, err := a.Register("ana@example.org", "secret1", "Ana Lima")
	if err != nil {
		t.Fatal(err)
	}
	if id, err := a.accountID(); err != nil || id != u.ID {
		t.Fatalf("accountID = %q, %v; want %s", id, err, u.ID)
	}
	if id, name, err := a.saveIdentity(); err != nil || id != u.ID || name != "Ana Lima" {
		t.Fatalf("saveIdentity = %q, %q, %v; want the account's id and name", id, name, err)
	}
	if err := a.SignOut(); err != nil {
		t.Fatal(err)
	}
	if id, err := a.accountID(); err != nil || id != "" {
		t.Fatalf("accountID after signing out = %q, %v", id, err)
	}
	if id, name, err := a.saveIdentity(); err != nil || id != "" || name != "" {
		t.Fatalf("saveIdentity after signing out = %q, %q, %v; want an empty identity", id, name, err)
	}
}

func TestSaveIdentityReportsAnUnreadAccountFolder(t *testing.T) {
	a := &App{accountsErr: "the account folder could not be read"}
	if _, _, err := a.saveIdentity(); err == nil {
		t.Fatal("saveIdentity hid the account-folder error")
	}
}

func TestEarthdataTokensAreStoredPerSignedInProfileWithoutReturningTheSecret(t *testing.T) {
	keyring.MockInit()
	st, err := account.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close() })
	a := &App{accounts: st}
	first, err := a.Register("ana@example.org", "secret1", "Ana Lima")
	if err != nil {
		t.Fatal(err)
	}
	if configured, err := a.EarthdataTokenConfigured(); err != nil || configured {
		t.Fatalf("new profile token state = %t, %v; want not configured", configured, err)
	}
	const token = "earthdata-user-token"
	if err := a.SetEarthdataToken(token); err != nil {
		t.Fatal(err)
	}
	if configured, err := a.EarthdataTokenConfigured(); err != nil || !configured {
		t.Fatalf("saved profile token state = %t, %v; want configured", configured, err)
	}
	stored, err := keyring.Get(earthdataKeyringService, earthdataKeyringAccount(first.ID))
	if err != nil || stored != token {
		t.Fatal("the credential store did not keep the profile's token")
	}

	if _, err := a.Register("bruno@example.org", "secret2", "Bruno Reis"); err != nil {
		t.Fatal(err)
	}
	if configured, err := a.EarthdataTokenConfigured(); err != nil || configured {
		t.Fatalf("another profile token state = %t, %v; want not configured", configured, err)
	}
	if err := a.SetEarthdataToken("another-token"); err != nil {
		t.Fatal(err)
	}
	if err := a.ClearEarthdataToken(); err != nil {
		t.Fatal(err)
	}
	if configured, err := a.EarthdataTokenConfigured(); err != nil || configured {
		t.Fatalf("removed profile token state = %t, %v; want not configured", configured, err)
	}
}

func TestEarthdataTokensRejectEmptyAndMultilineValues(t *testing.T) {
	keyring.MockInit()
	st, err := account.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close() })
	a := &App{accounts: st}
	if _, err := a.Register("ana@example.org", "secret1", "Ana Lima"); err != nil {
		t.Fatal(err)
	}
	for _, token := range []string{"", " \t ", "first\nsecond"} {
		if err := a.SetEarthdataToken(token); err == nil {
			t.Fatal("accepted an empty or multiline token")
		}
	}
}

func TestWithoutTheAccountFolderTheApplicationWorksWithNobodySignedIn(t *testing.T) {
	a := &App{accountsErr: "the account folder was written by a newer TERRA application; update TERRA Ground Truth to use it"}
	if id, err := a.accountID(); err != nil || id != "" {
		t.Fatalf("accountID = %q, %v; want saves to go on with no account", id, err)
	}
	st := a.Account()
	if st.User != nil || st.Problem != a.accountsErr {
		t.Fatalf("Account = %+v, want the reason shown", st)
	}
	if _, err := a.SignIn("ana@example.org", "secret1"); err == nil || err.Error() != a.accountsErr {
		t.Fatalf("SignIn = %v, want the reason", err)
	}
}

func TestAWrongPasswordAndATakenEmailSayWhatToDo(t *testing.T) {
	st, err := account.Open(t.TempDir())
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { _ = st.Close() })
	a := &App{accounts: st}
	if _, err := a.Register("ana@example.org", "secret1", "Ana"); err != nil {
		t.Fatal(err)
	}
	if _, err := a.SignIn("ana@example.org", "wrong"); err == nil || err.Error() != "the email or the password is not right" {
		t.Fatalf("SignIn with a wrong password = %v", err)
	}
	if _, err := a.Register("ANA@example.org", "secret2", "Ana"); err == nil ||
		err.Error() != "that email already has an account; sign in with it, or register another email" {
		t.Fatalf("Register of a taken email = %v", err)
	}
	if _, err := a.SetAccountPicture("banner", "data:image/png;base64,AA=="); err == nil {
		t.Fatal("a picture with no such name was accepted")
	}
}
