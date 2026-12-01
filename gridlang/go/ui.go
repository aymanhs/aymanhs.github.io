package main

import (
	"fmt"
	"image"
	"math"
	"sync/atomic"
	"time"

	"github.com/egoist/mygo"
	"github.com/egoist/mygo/ui"
)

// uiApp is the state behind the --ui window. All fields are touched on the
// UI thread (view/input) except finished, which is atomic.
type uiApp struct {
	s        *Surface
	cam      *Camera
	win      *mygo.Window
	title    string
	finished atomic.Bool
	quit     func() // test hook; defaults to closing the window

	bmp     *ui.Bitmap
	bmpVer  uint64
	bmpMode string
	bmpW    int
	bmpH    int
	camGen  uint64
	bmpGen  uint64
	fitted  bool
	size2D  image.Point
	down    bool
	panning bool
	lastX   float32
	lastY   float32

	debug    atomic.Bool // F3 overlay
	updTimes []time.Time // recent surface-update draws (for fps)
	lastVer  uint64
	frameMS  float64 // last draw cost (render + upload)
}

var (
	uiMuted = ui.RGB(140, 140, 150)
	uiBG    = ui.RGB(24, 24, 28)
	uiBar   = ui.RGB(36, 36, 42)
)

// RunUI opens the native window and blocks until it is closed. done (may be
// nil) is closed by the caller when the script finishes; onClose (may be
// nil) runs once after the user closes the window.
func RunUI(s *Surface, title string, done <-chan struct{}, onClose func()) error {
	a := &uiApp{s: s, cam: NewCamera(), title: title}
	stop := make(chan struct{})
	mygo.App.WhenReady(func() {
		a.win = mygo.NewWindow(mygo.WindowOptions{
			Title:           title,
			Width:           900,
			Height:          700,
			MinWidth:        320,
			MinHeight:       240,
			BackgroundColor: "#18181c",
			Content:         ui.View(a.view),
		})
		a.win.OnClosed(func() {
			close(stop)
			if onClose != nil {
				onClose()
			}
			mygo.App.Quit()
		})
		go a.poll(stop, done)
	})
	return mygo.App.Run()
}

// poll wakes the UI only when the surface changed (or the script finished).
func (a *uiApp) poll(stop <-chan struct{}, done <-chan struct{}) {
	t := time.NewTicker(33 * time.Millisecond)
	defer t.Stop()
	last := ^uint64(0)
	lastMode := ""
	tick := 0
	for {
		select {
		case <-stop:
			return
		case <-done:
			done = nil // nil channel blocks forever: fire once
			a.finished.Store(true)
			a.win.Update(func() { a.win.SetTitle(a.title + " — finished") })
		case <-t.C:
			v, m := a.s.Version(), a.s.Mode()
			tick++
			if v != last || m != lastMode || (a.debug.Load() && tick%15 == 0) {
				last, lastMode = v, m
				a.win.Update(func() {})
			}
		}
	}
}

func (a *uiApp) close() {
	if a.quit != nil {
		a.quit()
	} else if a.win != nil {
		a.win.Close()
	}
}

func (a *uiApp) view(c *ui.Context) {
	mode := a.s.Mode()
	root := ui.Column(c).Fill().Background(uiBG)
	c.OnShortcut(0, ui.KeyEscape, a.close)
	c.OnShortcut(0, ui.KeyF3, func() { a.debug.Store(!a.debug.Load()); a.win.Update(func() {}) })
	c.OnShortcut(ui.Ctrl, ui.KeyQ, a.close)
	root.Children(func() {
		stage := ui.Box(c).Grow(1).Background(uiBG)
		stage.Draw(func(p *ui.Painter, r ui.Rect) { a.draw(p, r, mode) })
		if mode == "3d" {
			stage.HandleInput(a.input)
			stage.Cursor(ui.CursorGrab)
		}
		bar := ui.Row(c).Padding(4, 10, 4, 10).Gap(14).Background(uiBar)
		bar.Children(func() {
			ui.Text(c, a.status(mode)).FontSize(12).TextColor(uiMuted)
		})
	})
}

func (a *uiApp) status(mode string) string {
	s := mode
	switch mode {
	case "2d":
		if a.size2D.X > 0 {
			s += fmt.Sprintf(" · %d×%d px", a.size2D.X, a.size2D.Y)
		}
		s += " · F3: stats"
	case "3d":
		s += " · F3: stats · drag: orbit · shift/right-drag: pan · wheel: zoom · double-click: fit"
	}
	if a.finished.Load() {
		s += " · script finished"
	}
	return s
}

// show pushes img into the (reused) bitmap.
func (a *uiApp) show(img *image.RGBA, pixelated bool) *ui.Bitmap {
	if a.bmp == nil {
		a.bmp = ui.NewBitmap(img)
		if pixelated {
			a.bmp.Pixelated()
		}
		return a.bmp
	}
	a.bmp.Update(img)
	return a.bmp
}

func (a *uiApp) draw(p *ui.Painter, r ui.Rect, mode string) {
	t0 := time.Now()
	ver := a.s.Version()
	a.drawScene(p, r, mode)
	if !a.debug.Load() {
		return
	}
	if ver != a.lastVer {
		a.lastVer = ver
		a.frameMS = float64(time.Since(t0).Microseconds()) / 1000
		a.updTimes = append(a.updTimes, t0)
	}
	cut := t0.Add(-time.Second)
	for len(a.updTimes) > 0 && a.updTimes[0].Before(cut) {
		a.updTimes = a.updTimes[1:]
	}
	lines := []string{
		fmt.Sprintf("%d fps · draw %.1f ms", len(a.updTimes), a.frameMS),
		fmt.Sprintf("mode %s · %d voxels · v%d", mode, a.s.VoxelCount(), ver),
	}
	if mode == "3d" {
		lines = append(lines, fmt.Sprintf("%d×%d · yaw %.0f° pitch %.0f° · scale %.2f", a.bmpW, a.bmpH,
			a.cam.Yaw*180/math.Pi, a.cam.Pitch*180/math.Pi, a.cam.Scale))
	}
	box := ui.Rect{X: r.X + 8, Y: r.Y + 8, W: 330, H: float32(len(lines))*16 + 10}
	p.Fill(box, ui.RGBA(0, 0, 0, 0.7), 4)
	for i, l := range lines {
		p.Text(box.X+8, box.Y+5+float32(i)*16, l, 12, ui.RGB(120, 230, 140))
	}
}

func (a *uiApp) drawScene(p *ui.Painter, r ui.Rect, mode string) {
	switch mode {
	case "2d":
		ver := a.s.Version()
		if a.bmp == nil || a.bmpMode != "2d" || a.bmpVer != ver {
			img := a.s.Snapshot2D()
			if img == nil || img.Bounds().Empty() {
				return
			}
			a.size2D = img.Bounds().Size()
			a.bmp = nil // 2D <-> 3D switch or new size: fresh bitmap
			a.show(img, true)
			a.bmpMode, a.bmpVer = "2d", ver
		}
		p.Image(a.bmp, r, ui.Contain)
	case "3d":
		if !a.fitted {
			a.cam.FitTo(a.s)
			a.fitted = true
			a.camGen++
		}
		sc := p.Scale()
		w, h := max(1, int(r.W*sc)), max(1, int(r.H*sc))
		ver := a.s.Version()
		if a.bmp == nil || a.bmpMode != "3d" || a.bmpVer != ver || a.bmpW != w || a.bmpH != h || a.bmpGen != a.camGen {
			img := a.s.Render3D(w, h, a.cam)
			if img == nil {
				return
			}
			if a.bmpMode != "3d" || a.bmpW != w || a.bmpH != h {
				a.bmp = nil
			}
			a.show(img, false)
			a.bmpMode, a.bmpVer, a.bmpW, a.bmpH, a.bmpGen = "3d", ver, w, h, a.camGen
		}
		p.Image(a.bmp, r, ui.FillBox)
	default:
		msg := "console mode — no drawing yet"
		p.Text(r.X+r.W/2-float32(len(msg))*3.6, r.Y+r.H/2-8, msg, 14, uiMuted)
	}
}

// orbitRadPerPx converts pointer pixels to radians (Orbit takes radians).
const orbitRadPerPx = 0.008

// Camera conventions used here: Orbit(dx, dy) takes radians (pixels * orbitRadPerPx),
// Pan(dx, dy) pointer pixel deltas, Zoom(n) takes wheel notches (positive =
// zoom in).
func (a *uiApp) input(ev ui.InputEvent) bool {
	switch ev.Kind {
	case ui.InputPointerDown:
		a.down = true
		a.panning = ev.Button != 0 || ev.Mods&ui.Shift != 0
		a.lastX, a.lastY = ev.X, ev.Y
		if ev.Clicks == 2 {
			a.cam.FitTo(a.s)
			a.camGen++
			a.down = false
		}
		return true
	case ui.InputPointerMove:
		if !a.down {
			return false
		}
		dx, dy := float64(ev.X-a.lastX), float64(ev.Y-a.lastY)
		a.lastX, a.lastY = ev.X, ev.Y
		if a.panning {
			a.cam.Pan(dx, dy)
		} else {
			a.cam.Orbit(-dx*orbitRadPerPx, dy*orbitRadPerPx)
		}
		a.camGen++
		return true
	case ui.InputPointerUp:
		a.down = false
		return true
	case ui.InputScroll:
		a.cam.Zoom(-float64(ev.DY) / 100)
		a.camGen++
		return true
	}
	return false
}
