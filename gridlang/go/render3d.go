package main

import (
	"image"
	"image/color"
	"math"
)

// Camera is an orbit camera around Target. With Auto set (NewCamera default)
// Render3D re-frames Target and Dist to the voxel bounding box every frame, so
// growing scenes stay in view; Orbit/Zoom/Pan still apply on top.
type Camera struct {
	Yaw, Pitch float64 // radians; Pitch clamped to ±~89°
	Dist       float64 // fitted base distance (set by FitTo)
	Scale      float64 // user zoom multiplier on Dist (1 = fitted)
	PanX, PanY float64 // world-space pan offset (x, y); PanZ below
	PanZ       float64
	TX, TY, TZ float64 // orbit target (world)
	Auto       bool    // refit on every Render3D
	aspect     float64
}

const camFOV = 45 * math.Pi / 180 // vertical field of view

// NewCamera returns an auto-framing, isometric-ish camera (yaw 45°, pitch 30°).
func NewCamera() *Camera {
	return &Camera{Yaw: math.Pi / 4, Pitch: 30 * math.Pi / 180, Scale: 1, Auto: true, Dist: 100}
}

// Orbit rotates by dx, dy radians (dx = yaw, dy = pitch).
func (c *Camera) Orbit(dx, dy float64) {
	c.Yaw += dx
	c.Pitch += dy
	lim := 89 * math.Pi / 180
	c.Pitch = math.Max(-lim, math.Min(lim, c.Pitch))
}

// Zoom: positive delta zooms in (one wheel notch ≈ 1).
func (c *Camera) Zoom(delta float64) {
	if c.Scale <= 0 {
		c.Scale = 1
	}
	c.Scale = math.Max(0.02, math.Min(50, c.Scale*math.Pow(0.9, delta)))
}

// Pan shifts the view by dx, dy pixels (at ~600px viewport height).
func (c *Camera) Pan(dx, dy float64) {
	k := c.eff() * math.Tan(camFOV/2) * 2 / 600
	r, u, _ := c.basis()
	c.PanX += (-dx*r[0] + dy*u[0]) * k
	c.PanY += (-dx*r[1] + dy*u[1]) * k
	c.PanZ += (-dx*r[2] + dy*u[2]) * k
}

func (c *Camera) eff() float64 {
	s := c.Scale
	if s <= 0 {
		s = 1
	}
	return c.Dist * s
}

// basis returns right, up, forward unit vectors (y-up world).
func (c *Camera) basis() (r, u, f [3]float64) {
	cp, sp := math.Cos(c.Pitch), math.Sin(c.Pitch)
	dir := [3]float64{cp * math.Sin(c.Yaw), sp, cp * math.Cos(c.Yaw)} // target -> eye
	f = [3]float64{-dir[0], -dir[1], -dir[2]}
	r = norm3(cross3(f, [3]float64{0, 1, 0}))
	u = cross3(r, f)
	return
}

func (c *Camera) eye() [3]float64 {
	cp, sp := math.Cos(c.Pitch), math.Sin(c.Pitch)
	d := c.eff()
	return [3]float64{
		c.TX + c.PanX + d*cp*math.Sin(c.Yaw),
		c.TY + c.PanY + d*sp,
		c.TZ + c.PanZ + d*cp*math.Cos(c.Yaw),
	}
}

// FitTo frames the voxel bounding box of s.
func (c *Camera) FitTo(s *Surface) {
	s.mu.Lock()
	c.fitLocked(s)
	s.mu.Unlock()
}

func (c *Camera) fitLocked(s *Surface) {
	if len(s.vox) == 0 {
		c.TX, c.TY, c.TZ, c.Dist = 0, 0, 0, 4*s.spacing
		return
	}
	lo := [3]float64{math.Inf(1), math.Inf(1), math.Inf(1)}
	hi := [3]float64{math.Inf(-1), math.Inf(-1), math.Inf(-1)}
	for k := range s.vox {
		for a := 0; a < 3; a++ {
			v := float64(k[a])
			lo[a] = math.Min(lo[a], v)
			hi[a] = math.Max(hi[a], v)
		}
	}
	var half [3]float64
	for a := 0; a < 3; a++ {
		half[a] = (hi[a]-lo[a])/2*s.spacing + s.voxelSize/2
	}
	c.TX = (lo[0] + hi[0]) / 2 * s.spacing
	c.TY = (lo[1] + hi[1]) / 2 * s.spacing
	c.TZ = (lo[2] + hi[2]) / 2 * s.spacing
	rad := math.Sqrt(half[0]*half[0] + half[1]*half[1] + half[2]*half[2])
	asp := c.aspect
	if asp <= 0 {
		asp = 4.0 / 3
	}
	fov := camFOV
	if asp < 1 { // narrow viewport: horizontal fov is the limit
		fov = 2 * math.Atan(math.Tan(camFOV/2)*asp)
	}
	c.Dist = rad / math.Sin(fov/2) * 1.05
}

func cross3(a, b [3]float64) [3]float64 {
	return [3]float64{a[1]*b[2] - a[2]*b[1], a[2]*b[0] - a[0]*b[2], a[0]*b[1] - a[1]*b[0]}
}
func norm3(a [3]float64) [3]float64 {
	l := math.Sqrt(a[0]*a[0] + a[1]*a[1] + a[2]*a[2])
	if l == 0 {
		return a
	}
	return [3]float64{a[0] / l, a[1] / l, a[2] / l}
}
func dot3(a, b [3]float64) float64 { return a[0]*b[0] + a[1]*b[1] + a[2]*b[2] }

var bgColor = color.RGBA{0x1e, 0x1e, 0x1e, 255}

// face directions: axis, sign
var faceDirs = [6]struct {
	axis, sign int
	shade      float64
}{}

var faceShade [6]float64

func init() {
	l := norm3([3]float64{0.45, 1, 0.65})
	for i := 0; i < 6; i++ {
		axis, sign := i/2, 1
		if i%2 == 1 {
			sign = -1
		}
		var n [3]float64
		n[axis] = float64(sign)
		faceShade[i] = 0.42 + 0.58*math.Max(0, dot3(n, l))
		faceDirs[i].axis, faceDirs[i].sign = axis, sign
	}
}

type pvert struct{ x, y, iz, uz, vz float64 }

type face struct {
	v       [4]pvert
	r, g, b float64
	big     bool
}

// Render3D software-renders the voxel scene (z-buffered, flat-shaded cubes).
func (s *Surface) Render3D(w, h int, cam *Camera) *image.RGBA {
	if w < 1 {
		w = 1
	}
	if h < 1 {
		h = 1
	}
	img := image.NewRGBA(image.Rect(0, 0, w, h))
	fillRGBA(img, bgColor)
	if cam == nil {
		cam = NewCamera()
	}

	s.mu.Lock()
	cam.aspect = float64(w) / float64(h)
	if cam.Auto || cam.Dist <= 0 {
		cam.fitLocked(s)
	}
	faces := s.buildFaces(cam, w, h)
	s.mu.Unlock()

	zb := make([]float32, w*h)
	for i := range faces {
		f := &faces[i]
		fr, fg, fb := f.r, f.g, f.b
		rasterTri(img, zb, w, h, f.v[0], f.v[1], f.v[2], fr, fg, fb, f.big)
		rasterTri(img, zb, w, h, f.v[0], f.v[2], f.v[3], fr, fg, fb, f.big)
	}
	return img
}

// buildFaces projects all visible, un-occluded faces. Caller holds s.mu.
func (s *Surface) buildFaces(cam *Camera, w, h int) []face {
	eye := cam.eye()
	right, up, fwd := cam.basis()
	focal := float64(h) / 2 / math.Tan(camFOV/2)
	cx, cy := float64(w)/2, float64(h)/2
	half := s.voxelSize / 2
	sp := s.spacing
	const near = 0.5
	touching := s.voxelSize >= s.spacing // else gaps: neighbour faces stay visible

	faces := make([]face, 0, len(s.vox)*2)
	for k, col := range s.vox {
		cxw, cyw, czw := float64(k[0])*sp, float64(k[1])*sp, float64(k[2])*sp
		centre := [3]float64{cxw, cyw, czw}
		for fi := 0; fi < 6; fi++ {
			axis, sign := faceDirs[fi].axis, faceDirs[fi].sign
			nk := k
			nk[axis] += sign
			if touching {
				if _, ok := s.vox[nk]; ok {
					continue
				}
			}
			// back-face cull
			fc := centre
			fc[axis] += float64(sign) * half
			if float64(sign)*(eye[axis]-fc[axis]) <= 0 {
				continue
			}
			t1, t2 := (axis+1)%3, (axis+2)%3
			var f face
			ok := true
			var minx, maxx float64 = math.Inf(1), math.Inf(-1)
			for ci := 0; ci < 4; ci++ {
				a, b := -1.0, -1.0
				switch ci {
				case 1:
					a = 1
				case 2:
					a, b = 1, 1
				case 3:
					b = 1
				}
				p := fc
				p[t1] += a * half
				p[t2] += b * half
				d := [3]float64{p[0] - eye[0], p[1] - eye[1], p[2] - eye[2]}
				z := dot3(d, fwd)
				if z < near {
					ok = false
					break
				}
				x := dot3(d, right)
				y := dot3(d, up)
				iz := 1 / z
				u, v := (a+1)/2, (b+1)/2
				sx := cx + focal*x*iz
				f.v[ci] = pvert{sx, cy - focal*y*iz, iz, u * iz, v * iz}
				minx = math.Min(minx, sx)
				maxx = math.Max(maxx, sx)
			}
			if !ok {
				continue
			}
			f.big = maxx-minx > 10
			sh := faceShade[fi]
			f.r, f.g, f.b = float64(col.R)*sh, float64(col.G)*sh, float64(col.B)*sh
			faces = append(faces, f)
		}
	}
	return faces
}

func edgeFn(ax, ay, bx, by, px, py float64) float64 {
	return (px-ax)*(by-ay) - (py-ay)*(bx-ax)
}

func rasterTri(img *image.RGBA, zb []float32, w, h int, a, b, c pvert, r, g, bl float64, outline bool) {
	area := edgeFn(a.x, a.y, b.x, b.y, c.x, c.y)
	if area == 0 {
		return
	}
	minX := int(math.Floor(math.Min(a.x, math.Min(b.x, c.x))))
	maxX := int(math.Ceil(math.Max(a.x, math.Max(b.x, c.x))))
	minY := int(math.Floor(math.Min(a.y, math.Min(b.y, c.y))))
	maxY := int(math.Ceil(math.Max(a.y, math.Max(b.y, c.y))))
	if minX < 0 {
		minX = 0
	}
	if minY < 0 {
		minY = 0
	}
	if maxX > w-1 {
		maxX = w - 1
	}
	if maxY > h-1 {
		maxY = h - 1
	}
	inv := 1 / area
	br, bg, bb := uint8(math.Min(255, r)), uint8(math.Min(255, g)), uint8(math.Min(255, bl))
	dr, dg, db := uint8(r*0.65), uint8(g*0.65), uint8(bl*0.65)
	for y := minY; y <= maxY; y++ {
		py := float64(y) + 0.5
		for x := minX; x <= maxX; x++ {
			px := float64(x) + 0.5
			l0 := edgeFn(b.x, b.y, c.x, c.y, px, py) * inv
			l1 := edgeFn(c.x, c.y, a.x, a.y, px, py) * inv
			l2 := 1 - l0 - l1
			if l0 < -1e-9 || l1 < -1e-9 || l2 < -1e-9 {
				continue
			}
			iz := float32(l0*a.iz + l1*b.iz + l2*c.iz)
			zi := y*w + x
			if iz <= zb[zi] {
				continue
			}
			zb[zi] = iz
			pr, pg, pb := br, bg, bb
			if outline {
				u := (l0*a.uz + l1*b.uz + l2*c.uz) / float64(iz)
				v := (l0*a.vz + l1*b.vz + l2*c.vz) / float64(iz)
				const e = 0.04
				if u < e || u > 1-e || v < e || v > 1-e {
					pr, pg, pb = dr, dg, db
				}
			}
			i := y*img.Stride + x*4
			img.Pix[i], img.Pix[i+1], img.Pix[i+2], img.Pix[i+3] = pr, pg, pb, 255
		}
	}
}
