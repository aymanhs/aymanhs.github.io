package main

import (
	"fmt"
	"image"
	"image/color/palette"
	"image/draw"
	"image/gif"
	"os"
	"time"
)

type animation struct {
	cb      Value
	clear3d bool
	batch3d bool
}

type recorder struct {
	frames []*image.RGBA
	on     bool
	cam    *Camera
}

func (in *Interp) setupAnimation() {
	d := in.def
	d("animate", func(in *Interp, a []Value) Value {
		if !isCallable(arg(a, 0)) {
			throwf("animate() requires a function as first argument")
		}
		an := &animation{cb: a[0], batch3d: true}
		if m, ok := arg(a, 1).(*Map); ok {
			if v, ok := m.Lookup("clear3d"); ok {
				an.clear3d = truthy(v)
			}
			if v, ok := m.Lookup("batch3d"); ok {
				an.batch3d = truthy(v)
			}
		}
		in.anim = an
		return Undef
	})
	d("stop_animation", func(in *Interp, a []Value) Value {
		if in.anim != nil {
			in.anim = nil
			in.logMsg("Animation stopped by stop_animation()")
		}
		return Undef
	})
	d("record_animation", func(in *Interp, a []Value) Value {
		in.rec = &recorder{on: true}
		in.logMsg("Recording animation frames...")
		return Undef
	})
	d("stop_recording", func(in *Interp, a []Value) Value {
		if in.rec != nil && in.rec.on {
			in.rec.on = false
			in.logMsg(fmt.Sprintf("Recording stopped: %d frames captured", len(in.rec.frames)))
		}
		return Undef
	})
	d("clear_recording", func(in *Interp, a []Value) Value {
		in.rec = nil
		in.logMsg("Recording cleared")
		return Undef
	})
	d("get_animation_frames", func(in *Interp, a []Value) Value {
		n, on := 0, false
		if in.rec != nil {
			n, on = len(in.rec.frames), in.rec.on
		}
		return fmt.Sprintf(`{"frameCount":%d,"isRecording":%v,"renderingMode":%q,"timestamp":%q}`,
			n, on, in.surf.Mode(), time.Now().UTC().Format("2006-01-02T15:04:05.000Z"))
	})
	d("save_animation_gif", func(in *Interp, a []Value) Value {
		name := "animation.gif"
		if v := arg(a, 0); !isUndef(v) {
			name = jsString(v)
		}
		delay := optNum(a, 1, 33)
		if in.rec == nil || (!in.rec.on && len(in.rec.frames) == 0) {
			throwf("No animation frames recorded. Call record_animation() first and run an animation.")
		}
		in.rec.on = false
		if len(in.rec.frames) == 0 {
			in.logMsg("No frames to save")
			return Undef
		}
		in.logMsg(fmt.Sprintf("Creating GIF from %d frames...", len(in.rec.frames)))
		g := &gif.GIF{}
		for _, f := range in.rec.frames {
			p := image.NewPaletted(f.Bounds(), palette.Plan9)
			draw.FloydSteinberg.Draw(p, f.Bounds(), f, image.Point{})
			g.Image = append(g.Image, p)
			g.Delay = append(g.Delay, max(int(delay/10+0.5), 2))
		}
		fh, err := os.Create(name)
		if err != nil {
			throwf("Failed to write GIF: %s", err.Error())
		}
		defer fh.Close()
		if err := gif.EncodeAll(fh, g); err != nil {
			throwf("Failed to encode GIF: %s", err.Error())
		}
		in.logMsg(fmt.Sprintf("GIF saved: %s (%d frames)", name, len(in.rec.frames)))
		return Undef
	})
}

func (in *Interp) captureFrame() {
	r := in.rec
	if r == nil || !r.on {
		return
	}
	switch in.surf.Mode() {
	case "2d":
		if img := in.surf.Snapshot2D(); img != nil {
			r.frames = append(r.frames, img)
		}
	case "3d":
		if r.cam == nil {
			r.cam = NewCamera()
			r.cam.FitTo(in.surf)
		}
		r.frames = append(r.frames, in.surf.Render3D(640, 480, r.cam))
	}
}

// runAnimation drives a pending animate() callback until it returns false.
func (in *Interp) runAnimation() (err error) {
	a := in.anim
	if a == nil {
		return nil
	}
	start := time.Now()
	next := start
	frames := 0
	finish := func(msg string) {
		in.anim = nil
		el := time.Since(start).Seconds()
		in.logMsg(fmt.Sprintf(msg, frames, el, float64(frames)/el))
		in.flush()
	}
	defer func() {
		if r := recover(); r != nil {
			ge, ok := r.(*GridLangError)
			if !ok {
				panic(r)
			}
			in.flush()
			fmt.Fprintf(os.Stderr, "Animation error: %s\n", ge.Msg)
			in.anim = nil
			err = ge
		}
	}()
	for in.anim == a && !in.stop.Load() {
		frames++
		elapsed := time.Since(start).Seconds()
		if a.batch3d {
			in.surf.BeginBatch()
		}
		if a.clear3d {
			in.surf.Clear3D()
		}
		res := in.call(a.cb, []Value{elapsed})
		if a.batch3d {
			in.surf.EndBatch()
		}
		if b, ok := res.(bool); ok && !b {
			finish("Animation stopped: %d frames in %.3fs (avg: %.1f fps)")
			return nil
		}
		in.captureFrame()
		in.depth = 0
		in.flush()
		next = next.Add(time.Second / 60)
		if d := time.Until(next); d > 0 {
			time.Sleep(d)
		} else if d < -100*time.Millisecond {
			next = time.Now()
		}
	}
	return nil
}
