package annotation

import (
	"testing"
	"time"
)

func TestAnAccountsSavesAreItsOwnAcrossAnswersAndFrames(t *testing.T) {
	p, _ := newProject(t)
	for _, d := range []Draft{
		{Layer: "schools", FID: 1, Category: "present", Account: "account-ana"},
		{Layer: "schools", FID: 1, Category: "absent", Account: "account-ana"},
		// A save that changes nothing adds no row, so it is no save to count.
		{Layer: "schools", FID: 1, Category: "absent", Account: "account-ana"},
		{Layer: "schools", FID: 2, Category: "present", Account: "account-bruno"},
		{Layer: "schools", FID: 3, Category: "present"},
	} {
		if _, err := p.Save(d, Snapshot{}); err != nil {
			t.Fatal(err)
		}
	}
	saves, err := AccountSaves(p.Dir(), "account-ana", time.Time{})
	if err != nil {
		t.Fatal(err)
	}
	if len(saves) != 2 {
		t.Fatalf("%d saves by account-ana, want 2", len(saves))
	}
	if later, err := AccountSaves(p.Dir(), "account-ana", time.Now().Add(time.Hour)); err != nil || len(later) != 0 {
		t.Fatalf("saves after an hour from now = %v, %v; want none", later, err)
	}
	if _, err := AccountSaves(p.Dir(), "", time.Time{}); err == nil {
		t.Fatal("the saves made with nobody signed in were counted as an account's")
	}

	v, refs, img := newVideoProject(t)
	d := newDraft(img, inUruara, "2019-03-01")
	d.Account = "account-ana"
	if _, err := v.SaveFrame(d, refs); err != nil {
		t.Fatal(err)
	}
	frames, err := AccountSaves(v.Dir(), "account-ana", time.Time{})
	if err != nil || len(frames) != 1 {
		t.Fatalf("frame saves = %v, %v; want 1", frames, err)
	}
}

func TestCountingAnAccountsSavesNeitherUpgradesNorWritesTheProject(t *testing.T) {
	p, _ := newProject(t)
	if _, err := p.Save(Draft{Layer: "schools", FID: 1, Category: "present", Account: "account-ana"}, Snapshot{}); err != nil {
		t.Fatal(err)
	}
	// As an earlier build left it: version 5, before accounts were recorded.
	if _, err := p.db.Exec(`UPDATE project SET value = '5' WHERE key = 'schema_version'`); err != nil {
		t.Fatal(err)
	}
	saves, err := AccountSaves(p.Dir(), "account-ana", time.Time{})
	if err != nil || len(saves) != 0 {
		t.Fatalf("saves in a version 5 project = %v, %v; want none", saves, err)
	}
	v, err := p.value("schema_version")
	if err != nil || v != "5" {
		t.Fatalf("schema_version = %q, %v; want it left at 5", v, err)
	}
}
