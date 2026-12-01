package main

import (
	"image/color"
	"image/png"
	"os"
	"testing"
	"time"
)

func TestColorParse(t *testing.T) {
	cases := []struct {
		in string
		c  color.RGBA
		ok bool
	}{
		{"#fff", color.RGBA{255, 255, 255, 255}, true},
		{"#4ec9b0", color.RGBA{0x4e, 0xc9, 0xb0, 255}, true},
		{"#11223344", color.RGBA{0x11, 0x22, 0x33, 0x44}, true},
		{"rgb(10, 20, 30)", color.RGBA{10, 20, 30, 255}, true},
		{"rgba(10,20,30,0.5)", color.RGBA{10, 20, 30, 128}, true},
		{"hsl(0, 100%, 50%)", color.RGBA{255, 0, 0, 255}, true},
		{"hsl(120, 100%, 25%)", color.RGBA{0, 128, 0, 255}, true},
		{"  RED ", color.RGBA{255, 0, 0, 255}, true},
		{"skyblue", color.RGBA{135, 206, 235, 255}, true},
		{"nonsense", DefaultColor, false},
		{"#12", DefaultColor, false},
	}
	for _, tc := range cases {
		c, ok := ParseColor(tc.in)
		if c != tc.c || ok != tc.ok {
			t.Errorf("ParseColor(%q) = %v,%v want %v,%v", tc.in, c, ok, tc.c, tc.ok)
		}
	}
}

func TestSurface2D(t *testing.T) {
	s := NewSurface()
	if s.Snapshot2D() != nil {
		t.Fatal("expected nil snapshot before init")
	}
	s.Init2D(4, 5, 10)
	v0 := s.Version()
	s.SetCell(1, 2, color.RGBA{255, 0, 0, 255})
	if s.Version() == v0 || s.Mode() != "2d" {
		t.Fatal("version/mode not updated")
	}
	img := s.Snapshot2D()
	if img.Bounds().Dx() != 50 || img.Bounds().Dy() != 40 {
		t.Fatalf("size %v", img.Bounds())
	}
	if got := img.RGBAAt(25, 15); got != (color.RGBA{255, 0, 0, 255}) {
		t.Errorf("cell pixel %v", got)
	}
	if got := img.RGBAAt(20, 10); got != gridLineColor {
		t.Errorf("grid line pixel %v", got)
	}
	s.SetCell(99, 99, color.RGBA{}) // ignored
	s.DrawLine(0, 0, 49, 39, color.RGBA{0, 0, 255, 255}, 1)
	s.DrawLine(0, 39, 49, 0, color.RGBA{0, 0, 255, 255}, 4)
	s.DrawCircle(25, 20, 8, color.RGBA{0, 255, 0, 255}, true)
	s.DrawCircle(25, 20, 12, color.RGBA{0, 255, 0, 255}, false)
	s.DrawRect(2, 2, 6, 6, color.RGBA{1, 2, 3, 255}, true)
	s.DrawRect(-5, -5, 100, 100, color.RGBA{1, 2, 3, 255}, false)
	s.SetPixel(1000, 1000, color.RGBA{})
	img = s.Snapshot2D()
	if img.RGBAAt(25, 20) != (color.RGBA{0, 255, 0, 255}) || img.RGBAAt(4, 4) != (color.RGBA{1, 2, 3, 255}) {
		t.Error("shape pixels wrong")
	}
	s.Clear2D()
	if s.Snapshot2D().RGBAAt(25, 20).A != 0 {
		t.Error("clear failed")
	}
	// lazy canvas
	s2 := NewSurface()
	s2.DrawRect(0, 0, 5, 5, color.RGBA{9, 9, 9, 255}, true)
	if im := s2.Snapshot2D(); im == nil || im.Bounds().Dx() != 600 {
		t.Error("lazy canvas")
	}
	s2.DrawGrid([][]color.RGBA{{{255, 0, 0, 255}, {0, 255, 0, 255}}}, 8)
	if im := s2.Snapshot2D(); im.Bounds().Dx() != 16 || im.Bounds().Dy() != 8 || im.RGBAAt(4, 4) != (color.RGBA{255, 0, 0, 255}) {
		t.Error("DrawGrid")
	}
}

func TestSurfaceVoxels(t *testing.T) {
	s := NewSurface()
	s.Init3D(8, 10)
	s.BeginBatch()
	v := s.Version()
	s.SetVoxel(1, 2, 3, color.RGBA{1, 2, 3, 255})
	s.SetVoxel(0, 0, 0, color.RGBA{1, 2, 3, 255})
	if s.Version() != v {
		t.Error("version bumped inside batch")
	}
	s.EndBatch()
	if s.Version() == v {
		t.Error("EndBatch must bump")
	}
	if c, ok := s.GetVoxel(1, 2, 3); !ok || c.B != 3 {
		t.Error("GetVoxel")
	}
	s.RemoveVoxel(1, 2, 3)
	if s.VoxelCount() != 1 || len(s.Voxels()) != 1 {
		t.Error("count")
	}
	s.Clear3D()
	if s.VoxelCount() != 0 {
		t.Error("clear")
	}
}

func cube(s *Surface, n int) {
	s.Init3D(8, 10)
	s.BeginBatch()
	for x := 0; x < n; x++ {
		for y := 0; y < n; y++ {
			for z := 0; z < n; z++ {
				s.SetVoxel(x, y, z, color.RGBA{uint8(40 + x*200/n), uint8(40 + y*200/n), uint8(40 + z*200/n), 255})
			}
		}
	}
	s.EndBatch()
}

func countNonBG(img interface{ At(x, y int) color.Color }, w, h int) int {
	n := 0
	for y := 0; y < h; y++ {
		for x := 0; x < w; x++ {
			r, g, b, _ := img.At(x, y).RGBA()
			if uint8(r>>8) != bgColor.R || uint8(g>>8) != bgColor.G || uint8(b>>8) != bgColor.B {
				n++
			}
		}
	}
	return n
}

func TestRender3D(t *testing.T) {
	s := NewSurface()
	cube(s, 3)
	cam := NewCamera()
	img := s.Render3D(320, 240, cam)
	if n := countNonBG(img, 320, 240); n < 2000 {
		t.Fatalf("only %d non-bg pixels", n)
	}
	cam.Orbit(0.3, 0.1)
	cam.Zoom(1)
	cam.Pan(5, 5)
	if countNonBG(s.Render3D(320, 240, cam), 320, 240) == 0 {
		t.Fatal("empty after camera moves")
	}
	// empty scene and degenerate sizes must not panic
	e := NewSurface()
	e.Render3D(0, 0, nil)
	if dir := os.Getenv("RENDER_PNG_DIR"); dir != "" {
		big := NewSurface()
		cube(big, 6)
		big.RemoveVoxel(5, 5, 5)
		big.SetVoxel(7, 0, 0, color.RGBA{255, 200, 0, 255})
		f, _ := os.Create(dir + "/voxels.png")
		defer f.Close()
		png.Encode(f, big.Render3D(640, 480, NewCamera()))
	}
}

func TestRenderPerf(t *testing.T) {
	s := NewSurface()
	cube(s, 40)
	cam := NewCamera()
	s.Render3D(800, 600, cam) // warm
	start := time.Now()
	const n = 5
	for i := 0; i < n; i++ {
		s.Render3D(800, 600, cam)
	}
	t.Logf("40^3 solid (64k voxels) 800x600: %v/frame", time.Since(start)/n)
}

func BenchmarkRender3D40(b *testing.B) {
	s := NewSurface()
	cube(s, 40)
	cam := NewCamera()
	b.ResetTimer()
	for i := 0; i < b.N; i++ {
		s.Render3D(800, 600, cam)
	}
}
