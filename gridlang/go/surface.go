package main

import (
	"image"
	"image/color"
	"sync"
)

// Surface is the shared drawing state between the interpreter goroutine
// (writer) and a display backend (reader). All methods are goroutine-safe.
// Headless runs still draw into it (cheap), so --png export works too.
//
// Coordinates follow the original JS implementation:
//   - 2D: init_2d(gridSize, cellSize) makes a rows x cols grid of cellSize px
//     cells on a white canvas with #ddd grid lines. set_cell(row, col, color)
//     fills the cell inset by 1px. Pixel/line/circle/rect functions use raw
//     canvas pixel coordinates.
//   - 3D: voxels at integer (x,y,z); cube edge = voxelSize, pitch = spacing.
type Surface struct {
	mu      sync.Mutex
	mode    string // "console", "2d", "3d"
	version uint64

	// 2D state
	img        *image.RGBA
	rows, cols int
	cell       int

	// 3D state
	vox       map[[3]int]color.RGBA
	voxelSize float64
	spacing   float64
	batch     int
	frozen    *image.RGBA // 2D canvas as of BeginBatch, shown to the UI mid-frame
}

func NewSurface() *Surface {
	return &Surface{mode: "console", vox: map[[3]int]color.RGBA{}, voxelSize: 8, spacing: 10}
}

// Mode returns "console", "2d" or "3d".
func (s *Surface) Mode() string { s.mu.Lock(); defer s.mu.Unlock(); return s.mode }

// Version increments on every visible change; backends poll it to repaint.
func (s *Surface) Version() uint64 { s.mu.Lock(); defer s.mu.Unlock(); return s.version }

// ---- 2D (implemented in surface2d.go) ----
// Init2D(rows, cols, cell int)
// Clear2D()                                  // transparent clear like clearRect
// SetCell(row, col int, c color.RGBA)
// SetPixel(x, y float64, c color.RGBA)
// DrawLine(x1, y1, x2, y2 float64, c color.RGBA, width float64)
// DrawCircle(x, y, r float64, c color.RGBA, fill bool)
// DrawRect(x, y, w, h float64, c color.RGBA, fill bool)
// Snapshot2D() *image.RGBA                   // copy, safe to hand to UI/PNG

// ---- 3D (implemented in surface3d.go / render3d.go) ----
// Init3D(voxelSize, spacing float64)
// SetVoxel(x, y, z int, c color.RGBA)
// RemoveVoxel(x, y, z int)
// GetVoxel(x, y, z int) (color.RGBA, bool)
// Clear3D()
// BeginBatch() / EndBatch()                  // EndBatch bumps version once
// Render3D(w, h int, cam *Camera) *image.RGBA

// ---- colors (color.go) ----
// ParseColor(s string) (color.RGBA, bool)    // #rgb #rrggbb rgb() hsl() names
