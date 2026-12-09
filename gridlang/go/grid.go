package main

import "image/color"

type Grid struct {
	Data     []Value // rows (each *Array)
	W, H     int
	Diags    bool
	CellSize int
	ColorMap *Map
	in       *Interp
}

func newGrid(in *Interp, data Value) *Grid {
	arr, ok := data.(*Array)
	if !ok || len(arr.A) == 0 {
		throwAt(in.lastLine, in.lastCol, "TypeError", "Grid requires a 2D array")
	}
	first, ok := arr.A[0].(*Array)
	if !ok {
		throwAt(in.lastLine, in.lastCol, "TypeError", "Grid requires a 2D array")
	}
	cm := NewMap()
	cm.Set(".", "#f0f0f0")
	cm.Set("#", "#333333")
	return &Grid{Data: arr.A, W: len(first.A), H: len(arr.A), CellSize: 10, ColorMap: cm, in: in}
}

func (g *Grid) row(y int) *Array { return g.Data[y].(*Array) }

func (g *Grid) inBounds(x, y float64) bool {
	return x >= 0 && x < float64(g.W) && y >= 0 && y < float64(g.H)
}

func (g *Grid) cell(x, y float64) Value {
	if x != float64(int(x)) || y != float64(int(y)) {
		return Undef
	}
	r := g.Data[int(y)].(*Array)
	if int(x) < len(r.A) {
		return r.A[int(x)]
	}
	return Undef
}

// xy unpacks (x, y, rest...) or (Point, rest...).
func gridXY(a []Value) (x, y float64, rest []Value) {
	if p, ok := arg(a, 0).(*Point); ok {
		return p.X, p.Y, a[1:]
	}
	return toNum(arg(a, 0)), toNum(arg(a, 1)), safeTail(a, 2)
}

func safeTail(a []Value, n int) []Value {
	if len(a) <= n {
		return nil
	}
	return a[n:]
}

func (g *Grid) prop(name string) Value {
	switch name {
	case "width":
		return float64(g.W)
	case "height":
		return float64(g.H)
	case "diags":
		return g.Diags
	case "cellSize":
		return float64(g.CellSize)
	case "colorMap":
		return g.ColorMap
	}
	return Undef
}

// copied returns a deep copy of the cells (settings are copied too).
func (g *Grid) copied() *Grid {
	g.validateRows()
	rows := make([][]Value, g.H)
	for y := range rows {
		rows[y] = append([]Value(nil), g.row(y).A...)
	}
	return g.transformed(rows)
}

func (g *Grid) validateRows() {
	for _, r := range g.Data {
		ra, ok := r.(*Array)
		if !ok || len(ra.A) != g.W {
			throwAt(g.in.lastLine, g.in.lastCol, "TypeError", "Grid operation requires rectangular rows")
		}
	}
}

func (g *Grid) columns() [][]Value {
	g.validateRows()
	cols := make([][]Value, g.W)
	for x := range cols {
		cols[x] = make([]Value, g.H)
		for y := 0; y < g.H; y++ {
			cols[x][y] = g.row(y).A[x]
		}
	}
	return cols
}

func (g *Grid) transformed(rows [][]Value) *Grid {
	if len(rows) == 0 {
		throwAt(g.in.lastLine, g.in.lastCol, "TypeError", "Cannot transform a grid with no columns")
	}
	data := make([]Value, len(rows))
	for i, r := range rows {
		data[i] = newArr(r)
	}
	ng := newGrid(g.in, newArr(data))
	ng.Diags, ng.CellSize = g.Diags, g.CellSize
	cm := NewMap()
	g.ColorMap.Each(func(k, v Value) bool { cm.Set(k, v); return true })
	ng.ColorMap = cm
	return ng
}

func (g *Grid) member(name string) Value {
	if v := g.prop(name); !isUndef(v) {
		return v
	}
	if v := g.searchMember(name); v != nil {
		return v
	}
	m := func(fn func(in *Interp, a []Value) Value) Value { return method(name, fn) }
	switch name {
	case "get":
		return m(func(in *Interp, a []Value) Value {
			x, y, _ := gridXY(a)
			if !g.inBounds(x, y) {
				return nil
			}
			return g.cell(x, y)
		})
	case "set":
		return m(func(in *Interp, a []Value) Value {
			x, y, rest := gridXY(a)
			if !g.inBounds(x, y) {
				throwAt(in.lastLine, in.lastCol, "IndexError", "Grid index out of bounds: (%s, %s)", numStr(x), numStr(y))
			}
			if x == float64(int(x)) && y == float64(int(y)) {
				if len(rest) > 0 {
					g.row(int(y)).A[int(x)] = rest[0]
				} else {
					g.row(int(y)).A[int(x)] = Undef
				}
			}
			return Undef
		})
	case "inBounds":
		return m(func(in *Interp, a []Value) Value { x, y, _ := gridXY(a); return g.inBounds(x, y) })
	case "neighbors":
		return m(func(in *Interp, a []Value) Value {
			x, y, rest := gridXY(a)
			cb := arg(rest, 0)
			dirs := [][2]float64{{0, -1}, {-1, 0}, {1, 0}, {0, 1}}
			if g.Diags {
				dirs = [][2]float64{{-1, -1}, {0, -1}, {1, -1}, {-1, 0}, {1, 0}, {-1, 1}, {0, 1}, {1, 1}}
			}
			for _, d := range dirs {
				nx, ny := x+d[0], y+d[1]
				if g.inBounds(nx, ny) {
					in.call(cb, []Value{nx, ny, g.cell(nx, ny)})
				}
			}
			return Undef
		})
	case "n4", "n8":
		diag := name == "n8"
		return m(func(in *Interp, a []Value) Value {
			x, y, _ := gridXY(a)
			dirs := [][2]float64{{0, -1}, {-1, 0}, {1, 0}, {0, 1}}
			if diag {
				dirs = [][2]float64{{-1, -1}, {0, -1}, {1, -1}, {-1, 0}, {1, 0}, {-1, 1}, {0, 1}, {1, 1}}
			}
			var out []Value
			for _, d := range dirs {
				if nx, ny := x+d[0], y+d[1]; g.inBounds(nx, ny) {
					out = append(out, newPoint([]Value{nx, ny}))
				}
			}
			return newArr(out)
		})
	case "points": // points(value or predicate) -> every matching cell as a Point
		return m(func(in *Interp, a []Value) Value {
			var out []Value
			for y := 0; y < g.H; y++ {
				for x := 0; x < g.W; x++ {
					c := g.cell(float64(x), float64(y))
					var hit bool
					if isCallable(arg(a, 0)) {
						hit = truthy(in.call(arg(a, 0), []Value{c}))
					} else {
						hit = equalValues(c, arg(a, 0))
					}
					if hit {
						out = append(out, newPoint([]Value{float64(x), float64(y)}))
					}
				}
			}
			return newArr(out)
		})
	case "visit":
		return m(func(in *Interp, a []Value) Value {
			for y := 0; y < g.H; y++ {
				for x := 0; x < g.W; x++ {
					in.call(arg(a, 0), []Value{float64(x), float64(y), g.cell(float64(x), float64(y))})
				}
			}
			return Undef
		})
	case "find":
		return m(func(in *Interp, a []Value) Value {
			for y := 0; y < g.H; y++ {
				for x := 0; x < g.W; x++ {
					if truthy(in.call(arg(a, 0), []Value{g.cell(float64(x), float64(y))})) {
						return newArr([]Value{float64(x), float64(y)})
					}
				}
			}
			return nil
		})
	case "count":
		return m(func(in *Interp, a []Value) Value {
			n := 0
			for y := 0; y < g.H; y++ {
				for x := 0; x < g.W; x++ {
					if equalValues(g.cell(float64(x), float64(y)), arg(a, 0)) {
						n++
					}
				}
			}
			return float64(n)
		})
	case "rows":
		return m(func(in *Interp, a []Value) Value {
			g.validateRows()
			out := make([]Value, g.H)
			for y := range out {
				out[y] = newArr(append([]Value(nil), g.row(y).A...))
			}
			return newArr(out)
		})
	case "columns":
		return m(func(in *Interp, a []Value) Value {
			cols := g.columns()
			out := make([]Value, len(cols))
			for i, c := range cols {
				out[i] = newArr(c)
			}
			return newArr(out)
		})
	case "len":
		return m(func(in *Interp, a []Value) Value { return float64(g.H) })
	case "copy":
		return m(func(in *Interp, a []Value) Value { return g.copied() })
	case "map": // g.map(func(cell, p)) -> new Grid of the results
		return m(func(in *Interp, a []Value) Value {
			fn := arg(a, 0)
			if !isCallable(fn) {
				throwAt(in.lastLine, in.lastCol, "TypeError", "Grid.map() requires a function")
			}
			g.validateRows()
			rows := make([][]Value, g.H)
			for y := range rows {
				rows[y] = make([]Value, g.W)
				for x := 0; x < g.W; x++ {
					rows[y][x] = in.call(fn, []Value{g.row(y).A[x], &Point{X: float64(x), Y: float64(y)}})
				}
			}
			return g.transformed(rows)
		})
	case "transpose":
		return m(func(in *Interp, a []Value) Value { return g.transformed(g.columns()) })
	case "rotateCW":
		return m(func(in *Interp, a []Value) Value {
			cols := g.columns()
			for _, c := range cols {
				for i, j := 0, len(c)-1; i < j; i, j = i+1, j-1 {
					c[i], c[j] = c[j], c[i]
				}
			}
			return g.transformed(cols)
		})
	case "rotateCCW":
		return m(func(in *Interp, a []Value) Value {
			cols := g.columns()
			for i, j := 0, len(cols)-1; i < j; i, j = i+1, j-1 {
				cols[i], cols[j] = cols[j], cols[i]
			}
			return g.transformed(cols)
		})
	case "draw":
		return m(func(in *Interp, a []Value) Value {
			cells := make([][]color.RGBA, g.H)
			for y := range cells {
				cells[y] = make([]color.RGBA, g.W)
				for x := range cells[y] {
					cv, _ := g.ColorMap.Lookup(g.cell(float64(x), float64(y)))
					cs := "#ffffff"
					if truthy(cv) {
						cs = jsString(cv)
					}
					c, ok := ParseColor(cs)
					if !ok {
						c = color.RGBA{255, 255, 255, 255}
					}
					cells[y][x] = c
				}
			}
			in.surf.DrawGrid(cells, g.CellSize)
			return Undef
		})
	}
	return nil
}
