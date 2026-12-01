package main

import (
	"image"
	"image/color"
	"math"
)

var (
	gridLineColor = color.RGBA{0xdd, 0xdd, 0xdd, 255}
	cellLineColor = color.RGBA{0xcc, 0xcc, 0xcc, 255}
	white         = color.RGBA{255, 255, 255, 255}
)

// ensure2D lazily allocates the default 600x600 canvas. Caller holds s.mu.
func (s *Surface) ensure2D() {
	if s.img == nil {
		s.img = image.NewRGBA(image.Rect(0, 0, 600, 600))
		fillRGBA(s.img, white)
	}
	s.mode = "2d"
}

func fillRGBA(img *image.RGBA, c color.RGBA) {
	b := img.Bounds()
	for y := b.Min.Y; y < b.Max.Y; y++ {
		row := img.Pix[(y-b.Min.Y)*img.Stride : (y-b.Min.Y)*img.Stride+b.Dx()*4]
		for i := 0; i < len(row); i += 4 {
			row[i], row[i+1], row[i+2], row[i+3] = c.R, c.G, c.B, c.A
		}
	}
}

// put writes a pixel with source-over blending, clipped.
func put(img *image.RGBA, x, y int, c color.RGBA) {
	b := img.Bounds()
	if x < b.Min.X || y < b.Min.Y || x >= b.Max.X || y >= b.Max.Y {
		return
	}
	i := (y-b.Min.Y)*img.Stride + (x-b.Min.X)*4
	if c.A == 255 {
		img.Pix[i], img.Pix[i+1], img.Pix[i+2], img.Pix[i+3] = c.R, c.G, c.B, 255
		return
	}
	if c.A == 0 {
		return
	}
	a := uint32(c.A)
	ia := 255 - a
	img.Pix[i] = uint8((uint32(c.R)*a + uint32(img.Pix[i])*ia) / 255)
	img.Pix[i+1] = uint8((uint32(c.G)*a + uint32(img.Pix[i+1])*ia) / 255)
	img.Pix[i+2] = uint8((uint32(c.B)*a + uint32(img.Pix[i+2])*ia) / 255)
	img.Pix[i+3] = uint8(a + uint32(img.Pix[i+3])*ia/255)
}

func fillRectPx(img *image.RGBA, x0, y0, x1, y1 int, c color.RGBA) {
	for y := y0; y < y1; y++ {
		for x := x0; x < x1; x++ {
			put(img, x, y, c)
		}
	}
}

func bresenham(img *image.RGBA, x0, y0, x1, y1 int, c color.RGBA) {
	dx := absInt(x1 - x0)
	dy := -absInt(y1 - y0)
	sx, sy := 1, 1
	if x0 > x1 {
		sx = -1
	}
	if y0 > y1 {
		sy = -1
	}
	err := dx + dy
	for {
		put(img, x0, y0, c)
		if x0 == x1 && y0 == y1 {
			return
		}
		e2 := 2 * err
		if e2 >= dy {
			err += dy
			x0 += sx
		}
		if e2 <= dx {
			err += dx
			y0 += sy
		}
	}
}

func absInt(a int) int {
	if a < 0 {
		return -a
	}
	return a
}

func rnd(f float64) int { return int(math.Floor(f + 0.5)) }

// Init2D sets up a rows x cols grid of cell-pixel cells (white, #ddd lines).
func (s *Surface) Init2D(rows, cols, cell int) {
	if rows < 1 {
		rows = 1
	}
	if cols < 1 {
		cols = 1
	}
	if cell < 1 {
		cell = 1
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.mode = "2d"
	s.rows, s.cols, s.cell = rows, cols, cell
	w, h := cols*cell, rows*cell
	s.img = image.NewRGBA(image.Rect(0, 0, w, h))
	fillRGBA(s.img, white)
	for i := 0; i <= rows; i++ {
		y := i * cell
		for x := 0; x <= w; x++ {
			put(s.img, x, y, gridLineColor)
		}
	}
	for j := 0; j <= cols; j++ {
		x := j * cell
		for y := 0; y <= h; y++ {
			put(s.img, x, y, gridLineColor)
		}
	}
	s.bump3D()
}

// Clear2D makes every pixel transparent (canvas clearRect).
func (s *Surface) Clear2D() {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.ensure2D()
	for i := range s.img.Pix {
		s.img.Pix[i] = 0
	}
	s.bump3D()
}

// SetCell fills cell (row, col) inset by 1px. Out of range is ignored.
func (s *Surface) SetCell(row, col int, c color.RGBA) {
	s.mu.Lock()
	defer s.mu.Unlock()
	if row < 0 || row >= s.rows || col < 0 || col >= s.cols {
		return
	}
	s.ensure2D()
	x, y := col*s.cell+1, row*s.cell+1
	fillRectPx(s.img, x, y, x+s.cell-2, y+s.cell-2, c)
	s.bump3D()
}

func (s *Surface) SetPixel(x, y float64, c color.RGBA) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.ensure2D()
	put(s.img, int(math.Floor(x)), int(math.Floor(y)), c)
	s.bump3D()
}

func (s *Surface) DrawLine(x1, y1, x2, y2 float64, c color.RGBA, width float64) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.ensure2D()
	if width <= 1.5 {
		bresenham(s.img, rnd(x1), rnd(y1), rnd(x2), rnd(y2), c)
	} else {
		thickLine(s.img, x1, y1, x2, y2, width, c)
	}
	s.bump3D()
}

// thickLine fills the oriented rectangle around the segment (square caps off).
func thickLine(img *image.RGBA, x1, y1, x2, y2, w float64, c color.RGBA) {
	dx, dy := x2-x1, y2-y1
	l := math.Hypot(dx, dy)
	if l == 0 {
		r := w / 2
		fillRectPx(img, rnd(x1-r), rnd(y1-r), rnd(x1+r), rnd(y1+r), c)
		return
	}
	ux, uy := dx/l, dy/l
	h := w / 2
	minX := int(math.Floor(math.Min(x1, x2) - h))
	maxX := int(math.Ceil(math.Max(x1, x2) + h))
	minY := int(math.Floor(math.Min(y1, y2) - h))
	maxY := int(math.Ceil(math.Max(y1, y2) + h))
	b := img.Bounds()
	minX, minY = max(minX, b.Min.X), max(minY, b.Min.Y)
	maxX, maxY = min(maxX, b.Max.X-1), min(maxY, b.Max.Y-1)
	for y := minY; y <= maxY; y++ {
		for x := minX; x <= maxX; x++ {
			px, py := float64(x)+0.5-x1, float64(y)+0.5-y1
			along := px*ux + py*uy
			across := -px*uy + py*ux
			if along >= -h*0.5 && along <= l+h*0.5 && math.Abs(across) <= h {
				put(img, x, y, c)
			}
		}
	}
}

func (s *Surface) DrawCircle(x, y, r float64, c color.RGBA, fill bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.ensure2D()
	if r < 0 {
		return
	}
	b := s.img.Bounds()
	x0 := max(int(math.Floor(x-r-1)), b.Min.X)
	x1 := min(int(math.Ceil(x+r+1)), b.Max.X-1)
	y0 := max(int(math.Floor(y-r-1)), b.Min.Y)
	y1 := min(int(math.Ceil(y+r+1)), b.Max.Y-1)
	for py := y0; py <= y1; py++ {
		for px := x0; px <= x1; px++ {
			d := math.Hypot(float64(px)+0.5-x, float64(py)+0.5-y)
			if fill {
				if d <= r {
					put(s.img, px, py, c)
				}
			} else if math.Abs(d-r) <= 0.5 {
				put(s.img, px, py, c)
			}
		}
	}
	s.bump3D()
}

func (s *Surface) DrawRect(x, y, w, h float64, c color.RGBA, fill bool) {
	s.mu.Lock()
	defer s.mu.Unlock()
	s.ensure2D()
	if w < 0 {
		x, w = x+w, -w
	}
	if h < 0 {
		y, h = y+h, -h
	}
	x0, y0, x1, y1 := rnd(x), rnd(y), rnd(x+w), rnd(y+h)
	if fill {
		fillRectPx(s.img, x0, y0, x1, y1, c)
	} else {
		bresenham(s.img, x0, y0, x1, y0, c)
		bresenham(s.img, x0, y1, x1, y1, c)
		bresenham(s.img, x0, y0, x0, y1, c)
		bresenham(s.img, x1, y0, x1, y1, c)
	}
	s.bump3D()
}

// DrawGrid backs Grid.draw(): resizes the canvas to w*cell x h*cell, fills
// each cell and strokes a #ccc outline.
func (s *Surface) DrawGrid(cells [][]color.RGBA, cellSize int) {
	if cellSize < 1 {
		cellSize = 1
	}
	h := len(cells)
	w := 0
	for _, r := range cells {
		w = max(w, len(r))
	}
	if h == 0 || w == 0 {
		return
	}
	s.mu.Lock()
	defer s.mu.Unlock()
	s.mode = "2d"
	if s.img == nil || s.img.Bounds().Dx() != w*cellSize || s.img.Bounds().Dy() != h*cellSize {
		s.img = image.NewRGBA(image.Rect(0, 0, w*cellSize, h*cellSize))
		fillRGBA(s.img, white)
	}
	s.rows, s.cols, s.cell = h, w, cellSize
	for y, row := range cells {
		for x, c := range row {
			x0, y0 := x*cellSize, y*cellSize
			fillRectPx(s.img, x0, y0, x0+cellSize, y0+cellSize, c)
			for i := 0; i <= cellSize; i++ {
				put(s.img, x0+i, y0, cellLineColor)
				put(s.img, x0+i, y0+cellSize, cellLineColor)
				put(s.img, x0, y0+i, cellLineColor)
				put(s.img, x0+cellSize, y0+i, cellLineColor)
			}
		}
	}
	s.bump3D()
}

// Snapshot2D returns a copy of the 2D canvas (nil if never initialised).
func (s *Surface) Snapshot2D() *image.RGBA {
	s.mu.Lock()
	defer s.mu.Unlock()
	if s.batch > 0 && s.frozen != nil {
		return s.frozen // mid-frame: show the last completed frame
	}
	if s.img == nil {
		return nil
	}
	cp := image.NewRGBA(s.img.Bounds())
	copy(cp.Pix, s.img.Pix)
	return cp
}
