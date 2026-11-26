package main

import "testing"

func TestTheThemeIsTERRAsUntilAnotherIsChosenAndKept(t *testing.T) {
	t.Setenv("HOME", t.TempDir())
	t.Setenv("XDG_CONFIG_HOME", "")
	a := NewApp()
	if got := a.Theme(); got != ThemeTERRA {
		t.Fatalf("theme without a choice = %q", got)
	}
	if err := a.SetTheme(ThemeFrosted); err != nil {
		t.Fatal(err)
	}
	if got := NewApp().Theme(); got != ThemeFrosted {
		t.Fatalf("the chosen theme was not kept: %q", got)
	}
	if err := a.SetTheme("neon"); err == nil {
		t.Fatal("a theme that does not exist was kept")
	}
}
