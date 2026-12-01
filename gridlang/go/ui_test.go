package main

import (
	"image/color"
	"testing"

	"github.com/egoist/mygo/ui"
)

func TestUIConsoleMode(t *testing.T) {
	a := &uiApp{s: NewSurface(), cam: NewCamera()}
	tt := ui.NewTester(a.view, 600, 400)
	tt.Frame()
	if !tt.HasText("console") {
		t.Fatalf("status bar missing mode; texts: %v", tt.Texts())
	}
}

func TestUIEscapeCloses(t *testing.T) {
	closed := false
	a := &uiApp{s: NewSurface(), cam: NewCamera(), quit: func() { closed = true }}
	tt := ui.NewTester(a.view, 600, 400)
	tt.Frame()
	tt.Key(0, ui.KeyEscape)
	if !closed {
		t.Fatal("Esc did not close")
	}
}

func Test3DDragBumpsCamera(t *testing.T) {
	s := NewSurface()
	s.Init3D(8, 10)
	s.SetVoxel(0, 0, 0, rgba(255, 0, 0))
	a := &uiApp{s: s, cam: NewCamera()}
	tt := ui.NewTester(a.view, 600, 400)
	tt.Frame()
	g := a.camGen
	tt.Press(300, 200)
	tt.Move(340, 220)
	tt.Release(340, 220)
	if a.camGen == g {
		t.Fatal("drag did not move camera")
	}
}

func rgba(r, g, b uint8) color.RGBA { return color.RGBA{r, g, b, 255} }
