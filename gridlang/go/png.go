package main

import (
	"errors"
	"image"
	"image/png"
	"os"
)

// SaveSurfacePNG writes the current 2D canvas, or a w x h render of the 3D
// scene seen by a camera fitted to it, to path. Console mode is an error.
func SaveSurfacePNG(s *Surface, path string, w, h int) error {
	var img *image.RGBA
	switch s.Mode() {
	case "2d":
		img = s.Snapshot2D()
	case "3d":
		if w <= 0 {
			w = 800
		}
		if h <= 0 {
			h = 600
		}
		cam := NewCamera()
		cam.FitTo(s)
		img = s.Render3D(w, h, cam)
	default:
		return errors.New("nothing to save: script drew no 2D or 3D output")
	}
	if img == nil {
		return errors.New("nothing to save: empty surface")
	}
	f, err := os.Create(path)
	if err != nil {
		return err
	}
	if err := png.Encode(f, img); err != nil {
		f.Close()
		return err
	}
	return f.Close()
}
