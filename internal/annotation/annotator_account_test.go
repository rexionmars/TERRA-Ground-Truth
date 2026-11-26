package annotation

import (
	"encoding/json"
	"testing"
)

func TestAnAnswerRecordsTheAccountSignedInAtTheSaveBesideTheAnnotatorsName(t *testing.T) {
	p, _ := newProject(t)
	d := Draft{Layer: "schools", FID: 1, Category: "present", Account: "account-ana"}
	if _, err := p.Save(d, Snapshot{}); err != nil {
		t.Fatal(err)
	}
	d.Category, d.Account = "absent", "account-bruno"
	e, err := p.Save(d, Snapshot{})
	if err != nil {
		t.Fatal(err)
	}
	if e.Annotation.AnnotatorAccount != "account-bruno" || e.Annotation.Annotator != "A" {
		t.Fatalf("annotation = %+v, want the account of the last save beside the name", e.Annotation)
	}
	h, err := p.History("schools", 1)
	if err != nil {
		t.Fatal(err)
	}
	if len(h) != 2 || h[0].AnnotatorAccount != "account-ana" || h[1].AnnotatorAccount != "account-bruno" {
		t.Fatalf("history = %+v, want each revision with the account that saved it", h)
	}
}

func TestThePageCannotSendTheAccountASaveIsRecordedUnder(t *testing.T) {
	var d Draft
	if err := json.Unmarshal([]byte(`{"layer":"schools","fid":1,"Account":"x","account":"x"}`), &d); err != nil {
		t.Fatal(err)
	}
	var f FrameDraft
	if err := json.Unmarshal([]byte(`{"Account":"x","account":"x"}`), &f); err != nil {
		t.Fatal(err)
	}
	if d.Account != "" || f.Account != "" {
		t.Fatalf("an account came in from JSON: %q, %q", d.Account, f.Account)
	}
}

func TestAFrameRecordsTheAccountSignedInAtTheSave(t *testing.T) {
	p, refs, img := newVideoProject(t)
	d := newDraft(img, inUruara, "2019-03-01")
	d.Account = "account-ana"
	f, err := p.SaveFrame(d, refs)
	if err != nil {
		t.Fatal(err)
	}
	if f.AnnotatorAccount != "account-ana" || f.Annotator != "A" {
		t.Fatalf("frame = %+v", f)
	}
	h, err := p.FrameHistory(f.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(h) != 1 || h[0].AnnotatorAccount != "account-ana" {
		t.Fatalf("frame history = %+v", h)
	}
}
