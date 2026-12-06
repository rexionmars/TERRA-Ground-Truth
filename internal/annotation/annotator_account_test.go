package annotation

import (
	"encoding/json"
	"testing"
)

func TestAnAnswerRecordsTheProfileNameAndAccountFromEachSave(t *testing.T) {
	p, _ := newProject(t)
	d := Draft{Layer: "schools", FID: 1, Category: "present", Account: "account-ana", Annotator: "Ana"}
	if _, err := p.Save(d, Snapshot{}); err != nil {
		t.Fatal(err)
	}
	d.Category, d.Account, d.Annotator = "absent", "account-bruno", "Bruno"
	e, err := p.Save(d, Snapshot{})
	if err != nil {
		t.Fatal(err)
	}
	if e.Annotation.AnnotatorAccount != "account-bruno" || e.Annotation.Annotator != "Bruno" {
		t.Fatalf("annotation = %+v, want the last save's profile identity", e.Annotation)
	}
	h, err := p.History("schools", 1)
	if err != nil {
		t.Fatal(err)
	}
	if len(h) != 2 || h[0].AnnotatorAccount != "account-ana" || h[0].Annotator != "Ana" ||
		h[1].AnnotatorAccount != "account-bruno" || h[1].Annotator != "Bruno" {
		t.Fatalf("history = %+v, want each revision with its profile identity", h)
	}
}

func TestAProjectAnnotatorIsNotUsedWhenNoProfileWasSaved(t *testing.T) {
	p, _ := newProject(t)
	e, err := p.Save(Draft{Layer: "schools", FID: 1, Category: "present"}, Snapshot{})
	if err != nil {
		t.Fatal(err)
	}
	if e.Annotation.Annotator != "" || e.Annotation.AnnotatorAccount != "" {
		t.Fatalf("annotation = %+v, want no author when no TERRA profile was saved", e.Annotation)
	}

	video, refs, img := newVideoProject(t)
	f, err := video.SaveFrame(newDraft(img, inUruara, "2019-03-01"), refs)
	if err != nil {
		t.Fatal(err)
	}
	if f.Annotator != "" || f.AnnotatorAccount != "" {
		t.Fatalf("frame = %+v, want no author when no TERRA profile was saved", f)
	}
}

func TestThePageCannotSendTheAccountOrAnnotatorForASave(t *testing.T) {
	var d Draft
	if err := json.Unmarshal([]byte(`{"layer":"schools","fid":1,"Account":"x","account":"x","Annotator":"x","annotator":"x"}`), &d); err != nil {
		t.Fatal(err)
	}
	var f FrameDraft
	if err := json.Unmarshal([]byte(`{"Account":"x","account":"x","Annotator":"x","annotator":"x"}`), &f); err != nil {
		t.Fatal(err)
	}
	if d.Account != "" || d.Annotator != "" || f.Account != "" || f.Annotator != "" {
		t.Fatalf("an identity came in from JSON: draft=%+v frame=%+v", d, f)
	}
}

func TestAFrameRecordsTheProfileNameAndAccountAtTheSave(t *testing.T) {
	p, refs, img := newVideoProject(t)
	d := newDraft(img, inUruara, "2019-03-01")
	d.Account = "account-ana"
	d.Annotator = "Ana"
	f, err := p.SaveFrame(d, refs)
	if err != nil {
		t.Fatal(err)
	}
	if f.AnnotatorAccount != "account-ana" || f.Annotator != "Ana" {
		t.Fatalf("frame = %+v", f)
	}
	h, err := p.FrameHistory(f.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(h) != 1 || h[0].AnnotatorAccount != "account-ana" || h[0].Annotator != "Ana" {
		t.Fatalf("frame history = %+v", h)
	}
}
