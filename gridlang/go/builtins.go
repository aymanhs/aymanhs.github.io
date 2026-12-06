package main

import (
	"fmt"
	"io"
	"math"
	"math/big"
	"math/rand"
	"os"
	"sort"
	"strings"
	"time"
)

var startTime = time.Now()

func (in *Interp) def(name string, fn func(in *Interp, a []Value) Value) {
	in.setGlobal(name, &Builtin{Name: name, Fn: fn})
}

func num1(a []Value) float64 { return toNum(arg(a, 0)) }

func jsRound(x float64) float64 {
	if math.IsNaN(x) || math.IsInf(x, 0) || x == 0 {
		return x
	}
	f := math.Floor(x)
	if x-f >= 0.5 {
		return f + 1
	}
	return f
}

func strOrEmpty(v Value) (string, bool) { s, ok := v.(string); return s, ok }

func colorArg(v Value, def string) (c [4]uint8) {
	s := def
	if !isUndef(v) && v != nil {
		s = jsString(v)
	}
	rgba, _ := ParseColor(s)
	return [4]uint8{rgba.R, rgba.G, rgba.B, rgba.A}
}

// expandPoint replaces a Point at args[i] with its coordinates.
func expandPoint(args []Value, i, dims int) []Value {
	p, ok := arg(args, i).(*Point)
	if !ok {
		return args
	}
	coords := []Value{p.X, p.Y}
	if dims == 3 {
		coords = append(coords, p.Z)
	}
	out := append([]Value(nil), args[:i]...)
	out = append(out, coords...)
	return append(out, args[i+1:]...)
}

func optNum(a []Value, i int, def float64) float64 {
	if v := arg(a, i); !isUndef(v) {
		return toNum(v)
	}
	return def
}

func optBool(a []Value, i int, def bool) bool {
	if v := arg(a, i); !isUndef(v) {
		return truthy(v)
	}
	return def
}

func (in *Interp) getInput() string {
	if in.inputLoaded {
		return in.inputData
	}
	in.inputLoaded = true
	if in.inputFile != "" {
		b, err := os.ReadFile(in.inputFile)
		if err != nil {
			throwf("Failed to read input file: %s", in.inputFile)
		}
		in.inputData = string(b)
	} else if st, err := os.Stdin.Stat(); err == nil && st.Mode()&os.ModeCharDevice == 0 {
		b, _ := io.ReadAll(os.Stdin)
		in.inputData = string(b)
	}
	return in.inputData
}

func (in *Interp) inputFor(filename Value) string {
	if truthy(filename) {
		name := jsString(filename)
		if s, ok := in.inputs[name]; ok {
			return s
		}
		if b, err := os.ReadFile(name); err == nil {
			return string(b)
		}
		return ""
	}
	return in.getInput()
}

func nonEmptyLines(s string, trim bool) []string {
	var out []string
	for _, l := range strings.Split(s, "\n") {
		t := l
		if trim {
			t = trimSpace(l)
		}
		if len(t) > 0 {
			out = append(out, l)
		}
	}
	return out
}

func strArr(ss []string) *Array {
	out := make([]Value, len(ss))
	for i, s := range ss {
		out[i] = s
	}
	return newArr(out)
}

func (in *Interp) setupBuiltins() {
	d := in.def
	in.installExtras()
	in.installSearch()

	// collections
	d("Counter", func(in *Interp, a []Value) Value { return &Counter{NewMap()} })
	d("Stack", func(in *Interp, a []Value) Value { return &Stack{} })
	d("Queue", func(in *Interp, a []Value) Value { return &Queue{} })
	d("Deque", func(in *Interp, a []Value) Value { return &Deque{} })
	d("PriorityQueue", func(in *Interp, a []Value) Value { return &PQ{} })
	d("Point", func(in *Interp, a []Value) Value { return newPoint(a) })
	d("Set", func(in *Interp, a []Value) Value {
		v := arg(a, 0)
		if isUndef(v) {
			return newSet(nil)
		}
		arr, ok := v.(*Array)
		if !ok {
			throwf("Set() requires an array of values")
		}
		return newSet(arr.A)
	})
	d("Map", func(in *Interp, a []Value) Value { return mapFromPairs(a) })
	d("Grid", func(in *Interp, a []Value) Value { return newGrid(in, arg(a, 0)) })
	d("sort", func(in *Interp, a []Value) Value { return in.sortBuiltin(arg(a, 0), arg(a, 1)) })

	// io
	d("print", func(in *Interp, a []Value) Value {
		parts := make([]string, len(a))
		for i, v := range a {
			parts[i] = toStr(v)
		}
		in.printLine(strings.Join(parts, " "))
		return Undef
	})
	d("debug", func(in *Interp, a []Value) Value {
		if in.debug {
			parts := make([]string, len(a))
			for i, v := range a {
				parts[i] = toStr(v)
			}
			in.out.Flush()
			fmt.Fprintf(os.Stderr, "[DEBUG] %s\n", strings.Join(parts, " "))
		}
		return Undef
	})
	d("set_debug", func(in *Interp, a []Value) Value { in.debug = truthy(arg(a, 0)); return Undef })
	d("assert", func(in *Interp, a []Value) Value {
		if !truthy(arg(a, 0)) {
			msg := "Assertion failed"
			if m := arg(a, 1); !isUndef(m) {
				msg = jsString(m)
			}
			throwf("%s", msg)
		}
		return Undef
	})
	d("range", func(in *Interp, a []Value) Value { return rangeBuiltin(a) })

	// math
	d("bigint", func(in *Interp, a []Value) Value { return toBigInt(arg(a, 0)) })
	d("abs", func(in *Interp, a []Value) Value {
		if b, ok := arg(a, 0).(*big.Int); ok {
			return new(big.Int).Abs(b)
		}
		return math.Abs(num1(a))
	})
	d("pow", func(in *Interp, a []Value) Value { return arith("**", arg(a, 0), arg(a, 1)) })
	d("min", func(in *Interp, a []Value) Value { return minMax(a, true) })
	d("max", func(in *Interp, a []Value) Value { return minMax(a, false) })
	in.setGlobal("math", createMath())
	m1 := func(name string, fn func(float64) float64) {
		d(name, func(in *Interp, a []Value) Value { return fn(num1(a)) })
	}
	m1("sqrt", math.Sqrt)
	m1("floor", math.Floor)
	m1("ceil", math.Ceil)
	m1("round", jsRound)
	m1("sin", math.Sin)
	m1("cos", math.Cos)
	m1("tan", math.Tan)
	d("random", func(in *Interp, a []Value) Value { return rand.Float64() })
	d("clamp", func(in *Interp, a []Value) Value {
		v, lo, hi := arg(a, 0), arg(a, 1), arg(a, 2)
		if !isNum(v) || !isNum(lo) || !isNum(hi) {
			return 0.0
		}
		return math.Min(math.Max(v.(float64), lo.(float64)), hi.(float64))
	})
	d("lerp", func(in *Interp, a []Value) Value {
		s, e, t := arg(a, 0), arg(a, 1), arg(a, 2)
		if !isNum(s) || !isNum(e) || !isNum(t) {
			return 0.0
		}
		return s.(float64) + (e.(float64)-s.(float64))*t.(float64)
	})
	d("sign", func(in *Interp, a []Value) Value {
		f, ok := arg(a, 0).(float64)
		if !ok || f == 0 || math.IsNaN(f) {
			if ok {
				return f
			}
			return 0.0
		}
		if f > 0 {
			return 1.0
		}
		return -1.0
	})

	// containers
	d("keys", func(in *Interp, a []Value) Value {
		if m, ok := arg(a, 0).(*Map); ok {
			return newArr(m.Keys())
		}
		return newArr(nil)
	})
	d("values", func(in *Interp, a []Value) Value {
		if m, ok := arg(a, 0).(*Map); ok {
			return newArr(m.Values())
		}
		return newArr(nil)
	})
	d("len", func(in *Interp, a []Value) Value {
		switch x := arg(a, 0).(type) {
		case *Array:
			return float64(len(x.A))
		case string:
			return float64(strLen(x))
		case *Set:
			return float64(x.m.Len())
		case *Counter:
			return float64(x.m.Len())
		case *Stack:
			return float64(len(x.a))
		case *Queue:
			return float64(x.size())
		case *Deque:
			return float64(x.size)
		case *PQ:
			return float64(len(x.h))
		case *Map:
			return float64(x.Len())
		}
		return 0.0
	})
	d("append", func(in *Interp, a []Value) Value {
		if arr, ok := arg(a, 0).(*Array); ok {
			arr.A = append(arr.A, arg(a, 1))
		}
		return arg(a, 0)
	})
	d("add", func(in *Interp, a []Value) Value {
		if arr, ok := arg(a, 0).(*Array); ok {
			idx := arg(a, 2)
			if idx == nil || isUndef(idx) {
				arr.A = append(arr.A, arg(a, 1))
			} else {
				i := 0
				if f, ok := idx.(float64); ok {
					i = int(math.Floor(f))
				}
				if i < 0 {
					i = max(len(arr.A)+i, 0)
				}
				i = min(i, len(arr.A))
				arr.A = append(arr.A, nil)
				copy(arr.A[i+1:], arr.A[i:])
				arr.A[i] = arg(a, 1)
			}
		}
		return arg(a, 0)
	})
	d("remove", func(in *Interp, a []Value) Value {
		if m, ok := arg(a, 0).(*Map); ok {
			if len(a) != 2 {
				throwf("remove(map, key) requires exactly one key")
			}
			return m.Delete(a[1])
		}
		if arr, ok := arg(a, 0).(*Array); ok {
			idx := arg(a, 1)
			if idx == nil || isUndef(idx) {
				if len(arr.A) == 0 {
					return Undef
				}
				v := arr.A[len(arr.A)-1]
				arr.A = arr.A[:len(arr.A)-1]
				return v
			}
			i := 0
			if f, ok := idx.(float64); ok {
				i = int(math.Floor(f))
			}
			return arrRemoveAt(arr, i)
		}
		return nil
	})
	d("insert", func(in *Interp, a []Value) Value {
		arr, ok := arg(a, 0).(*Array)
		if !ok {
			return arg(a, 0)
		}
		i := 0
		if f, ok := arg(a, 1).(float64); ok {
			i = int(math.Floor(f)) // JS splice semantics: negative counts from the end, clamped
		}
		if i < 0 {
			i += len(arr.A)
			if i < 0 {
				i = 0
			}
		}
		if i > len(arr.A) {
			i = len(arr.A)
		}
		arr.A = append(arr.A, nil)
		copy(arr.A[i+1:], arr.A[i:])
		arr.A[i] = arg(a, 2)
		return arr
	})
	d("removeAt", func(in *Interp, a []Value) Value {
		arr, ok := arg(a, 0).(*Array)
		if !ok {
			return nil
		}
		i := 0
		if f, ok := arg(a, 1).(float64); ok {
			i = int(math.Floor(f))
		}
		if i < 0 || i >= len(arr.A) {
			return nil
		}
		return arrRemoveAt(arr, i)
	})
	d("clear", func(in *Interp, a []Value) Value {
		if arr, ok := arg(a, 0).(*Array); ok {
			arr.A = arr.A[:0]
		}
		return arg(a, 0)
	})
	d("count", func(in *Interp, a []Value) Value {
		n := 0
		if s, ok := arg(a, 0).(string); ok { // count(str, sub): non-overlapping occurrences
			if sub := jsString(arg(a, 1)); sub != "" {
				n = strings.Count(s, sub)
			}
			return float64(n)
		}
		if arr, ok := arg(a, 0).(*Array); ok {
			for _, v := range arr.A {
				if equalValues(v, arg(a, 1)) {
					n++
				}
			}
		}
		return float64(n)
	})
	arrs := func(name string, fn func(x, y []Value) []Value) {
		d(name, func(in *Interp, a []Value) Value {
			x, ok1 := arg(a, 0).(*Array)
			y, ok2 := arg(a, 1).(*Array)
			if !ok1 || !ok2 {
				return newArr(nil)
			}
			return newArr(fn(x.A, y.A))
		})
	}
	arrs("merge", func(x, y []Value) []Value { return append(append([]Value(nil), x...), y...) })
	arrs("diff", arrDiff)
	arrs("intersect", arrIntersect)
	arrs("union", func(x, y []Value) []Value { return valueSetKeys(append(append([]Value(nil), x...), y...)) })

	// conversion
	d("str", func(in *Interp, a []Value) Value {
		switch x := arg(a, 0).(type) {
		case *Set, *Array:
			return toStr(x)
		}
		return jsString(arg(a, 0))
	})
	d("int", func(in *Interp, a []Value) Value {
		switch x := arg(a, 0).(type) {
		case *big.Int:
			if x.Cmp(maxSafe) > 0 || x.Cmp(minSafe) < 0 {
				throwf("int() cannot safely convert this BigInt")
			}
			return bigToFloat(x)
		case float64:
			return math.Floor(x)
		case string:
			if base, ok := arg(a, 1).(float64); ok {
				return parseBase(x, int(base))
			}
			f := jsParseInt(x)
			if math.IsNaN(f) {
				return 0.0
			}
			return f
		case bool:
			if x {
				return 1.0
			}
		}
		return 0.0
	})
	d("float", func(in *Interp, a []Value) Value {
		switch x := arg(a, 0).(type) {
		case *big.Int:
			return bigToFloat(x)
		case float64:
			return x
		case string:
			f := jsParseFloat(x)
			if math.IsNaN(f) {
				return 0.0
			}
			return f
		case bool:
			if x {
				return 1.0
			}
		}
		return 0.0
	})
	d("bool", func(in *Interp, a []Value) Value { return truthy(arg(a, 0)) })

	// strings
	d("substr", func(in *Interp, a []Value) Value {
		s, ok := strOrEmpty(arg(a, 0))
		if !ok {
			return ""
		}
		l := arg(a, 2)
		if l == nil || isUndef(l) {
			return jsSubstring(s, arg(a, 1), Undef)
		}
		return jsSubstring(s, arg(a, 1), toNum(arg(a, 1))+toNum(l))
	})
	d("substring", func(in *Interp, a []Value) Value {
		s, ok := strOrEmpty(arg(a, 0))
		if !ok {
			return ""
		}
		end := arg(a, 2)
		if end == nil {
			end = Undef
		}
		return jsSubstring(s, arg(a, 1), end)
	})
	d("slice", func(in *Interp, a []Value) Value {
		end := arg(a, 2)
		if end == nil {
			end = Undef
		}
		switch x := arg(a, 0).(type) {
		case string:
			s, e := sliceBounds(strLen(x), arg(a, 1), end)
			return strSub(x, s, e)
		case *Array:
			s, e := sliceBounds(len(x.A), arg(a, 1), end)
			return newArr(append([]Value(nil), x.A[s:e]...))
		}
		return nil
	})
	d("split", func(in *Interp, a []Value) Value {
		s, ok := strOrEmpty(arg(a, 0))
		if !ok {
			return newArr(nil)
		}
		sep := " "
		if v := arg(a, 1); !isUndef(v) {
			if re, ok := v.(*Regex); ok {
				return re.member("split").(*Builtin).Fn(in, []Value{s})
			}
			sep = jsString(v)
		}
		return jsSplit(s, sep)
	})
	d("join", func(in *Interp, a []Value) Value {
		arr, ok := arg(a, 0).(*Array)
		if !ok {
			return ""
		}
		sep := ""
		if v := arg(a, 1); !isUndef(v) {
			sep = jsString(v)
		}
		return joinValues(arr.A, sep)
	})
	s1 := func(name string, fn func(string) string) {
		d(name, func(in *Interp, a []Value) Value {
			if s, ok := arg(a, 0).(string); ok {
				return fn(s)
			}
			return ""
		})
	}
	s1("upper", strings.ToUpper)
	s1("lower", strings.ToLower)
	s1("trim", trimSpace)
	d("replace", func(in *Interp, a []Value) Value {
		s, ok := arg(a, 0).(string)
		if !ok {
			return ""
		}
		var re *Regex
		if r, ok := arg(a, 1).(*Regex); ok {
			re = r
		} else {
			re = in.newRegex(jsString(arg(a, 1)))
		}
		return re.replaceAll(s, jsString(arg(a, 2)))
	})
	d("starts_with", func(in *Interp, a []Value) Value {
		s, ok := arg(a, 0).(string)
		return ok && strings.HasPrefix(s, jsString(arg(a, 1)))
	})
	d("ends_with", func(in *Interp, a []Value) Value {
		s, ok := arg(a, 0).(string)
		return ok && strings.HasSuffix(s, jsString(arg(a, 1)))
	})
	d("contains", func(in *Interp, a []Value) Value {
		switch x := arg(a, 0).(type) {
		case string:
			return strings.Contains(x, jsString(arg(a, 1)))
		case *Array:
			return containsValue(x.A, arg(a, 1))
		}
		return false
	})
	d("index_of", func(in *Interp, a []Value) Value {
		switch x := arg(a, 0).(type) {
		case *Array:
			return float64(indexOfValue(x.A, arg(a, 1)))
		case string:
			return float64(jsIndexOf(x, jsString(arg(a, 1))))
		}
		return -1.0
	})
	for alias, name := range map[string]string{"startsWith": "starts_with", "endsWith": "ends_with", "indexOf": "index_of"} {
		v, _ := in.globalLookup(name)
		in.setGlobal(alias, v)
	}
	d("char_at", func(in *Interp, a []Value) Value {
		s, ok := arg(a, 0).(string)
		if !ok {
			return ""
		}
		f := math.Floor(toNum(arg(a, 1)))
		if math.IsNaN(f) {
			f = 0
		}
		if v, ok := strCharAt(s, f).(string); ok {
			return v
		}
		return ""
	})
	d("char_code", func(in *Interp, a []Value) Value {
		s, ok := arg(a, 0).(string)
		if !ok {
			return 0.0
		}
		f := math.Floor(optNum(a, 1, 0))
		if math.IsNaN(f) {
			f = 0
		}
		if v, ok := strCharAt(s, f).(string); ok {
			return float64([]rune(v)[0])
		}
		return math.NaN()
	})
	d("from_char_code", func(in *Interp, a []Value) Value { return string(rune(int(num1(a)) & 0xFFFF)) })
	d("repeat", func(in *Interp, a []Value) Value {
		s, ok := arg(a, 0).(string)
		if !ok {
			return ""
		}
		n := int(math.Max(0, toNum(arg(a, 1))))
		if n*len(s) > 1<<28 {
			throwf("Invalid string length")
		}
		return strings.Repeat(s, n)
	})
	d("reverse", func(in *Interp, a []Value) Value {
		switch x := arg(a, 0).(type) {
		case string:
			r := []rune(x)
			for i, j := 0, len(r)-1; i < j; i, j = i+1, j-1 {
				r[i], r[j] = r[j], r[i]
			}
			return string(r)
		case *Array:
			return newArr(reversed(x.A))
		}
		return arg(a, 0)
	})

	// 2D drawing
	d("init_2d", func(in *Interp, a []Value) Value {
		rows, cols := 0.0, 0.0
		if arr, ok := arg(a, 0).(*Array); ok {
			rows, cols = toNum(arg(arr.A, 0)), toNum(arg(arr.A, 1))
		} else {
			rows = toNum(arg(a, 0))
			cols = rows
		}
		in.surf.Init2D(int(rows), int(cols), int(optNum(a, 1, 20)))
		return Undef
	})
	d("set_cell", func(in *Interp, a []Value) Value {
		isPt := false
		if _, ok := arg(a, 0).(*Point); ok {
			isPt = true
		}
		x := expandPoint(a, 0, 2)
		row, col := toNum(arg(x, 0)), toNum(arg(x, 1))
		if isPt {
			row, col = col, row
		}
		in.surf.SetCell(int(math.Floor(row)), int(math.Floor(col)), rgbaOf(colorArg(arg(x, 2), "black")))
		return Undef
	})
	d("clear_canvas", func(in *Interp, a []Value) Value { in.surf.Clear2D(); return Undef })
	d("set_pixel", func(in *Interp, a []Value) Value {
		x := expandPoint(a, 0, 2)
		in.surf.SetPixel(toNum(arg(x, 0)), toNum(arg(x, 1)), rgbaOf(colorArg(arg(x, 2), "black")))
		return Undef
	})
	d("draw_line", func(in *Interp, a []Value) Value {
		x := expandPoint(expandPoint(a, 0, 2), 2, 2)
		in.surf.DrawLine(toNum(arg(x, 0)), toNum(arg(x, 1)), toNum(arg(x, 2)), toNum(arg(x, 3)),
			rgbaOf(colorArg(arg(x, 4), "black")), optNum(x, 5, 1))
		return Undef
	})
	d("draw_circle", func(in *Interp, a []Value) Value {
		x := expandPoint(a, 0, 2)
		in.surf.DrawCircle(toNum(arg(x, 0)), toNum(arg(x, 1)), toNum(arg(x, 2)),
			rgbaOf(colorArg(arg(x, 3), "black")), optBool(x, 4, true))
		return Undef
	})
	d("draw_rect", func(in *Interp, a []Value) Value {
		x := expandPoint(a, 0, 2)
		in.surf.DrawRect(toNum(arg(x, 0)), toNum(arg(x, 1)), toNum(arg(x, 2)), toNum(arg(x, 3)),
			rgbaOf(colorArg(arg(x, 4), "black")), optBool(x, 5, true))
		return Undef
	})
	d("rgb", func(in *Interp, a []Value) Value {
		return fmt.Sprintf("rgb(%s, %s, %s)", jsString(arg(a, 0)), jsString(arg(a, 1)), jsString(arg(a, 2)))
	})
	d("hsl", func(in *Interp, a []Value) Value {
		return fmt.Sprintf("hsl(%s, %s%%, %s%%)", jsString(arg(a, 0)), jsString(arg(a, 1)), jsString(arg(a, 2)))
	})

	// 3D
	d("init_3d", func(in *Interp, a []Value) Value {
		in.surf.Init3D(optNum(a, 0, 8), optNum(a, 1, 10))
		return Undef
	})
	vox := func(a []Value) (int, int, int, []Value) {
		x := expandPoint(a, 0, 3)
		r := func(i int) int { return int(jsRound(toNum(arg(x, i)))) }
		return r(0), r(1), r(2), x
	}
	d("set_voxel", func(in *Interp, a []Value) Value {
		x, y, z, e := vox(a)
		in.surf.SetVoxel(x, y, z, rgbaOf(colorArg(arg(e, 3), "#4ec9b0")))
		return Undef
	})
	d("remove_voxel", func(in *Interp, a []Value) Value {
		x, y, z, _ := vox(a)
		in.surf.RemoveVoxel(x, y, z)
		return Undef
	})
	d("get_voxel", func(in *Interp, a []Value) Value {
		x, y, z, _ := vox(a)
		if c, ok := in.surf.GetVoxel(x, y, z); ok {
			return fmt.Sprintf("#%02x%02x%02x", c.R, c.G, c.B)
		}
		return nil
	})
	d("clear_3d", func(in *Interp, a []Value) Value { in.surf.Clear3D(); return Undef })
	d("begin_3d_batch", func(in *Interp, a []Value) Value { in.surf.BeginBatch(); return Undef })
	d("end_3d_batch", func(in *Interp, a []Value) Value { in.surf.EndBatch(); return Undef })

	// input
	d("input_string", func(in *Interp, a []Value) Value { return in.inputFor(arg(a, 0)) })
	d("input_lines", func(in *Interp, a []Value) Value {
		first, second := arg(a, 0), arg(a, 1)
		if isUndef(first) {
			first = nil
		}
		if isUndef(second) {
			second = nil
		}
		var mapper, filename Value
		if isCallable(first) {
			mapper, filename = first, second
		} else {
			mapper, filename = second, first
		}
		if filename != nil {
			if _, ok := filename.(string); !ok {
				throwf("input_lines() filename must be a string")
			}
		}
		if mapper != nil && !isCallable(mapper) {
			throwf("input_lines() mapper must be a function")
		}
		lines := nonEmptyLines(in.inputFor(filename), false)
		out := make([]Value, len(lines))
		for i, l := range lines {
			if mapper != nil {
				out[i] = in.call(mapper, []Value{l})
			} else {
				out[i] = l
			}
		}
		return newArr(out)
	})
	d("input_grid", func(in *Interp, a []Value) Value {
		typ := "char"
		if v := arg(a, 0); !isUndef(v) && v != nil {
			typ = jsString(v)
		}
		var sep *string
		if v := arg(a, 1); !isUndef(v) && v != nil {
			s := jsString(v)
			sep = &s
		}
		lines := nonEmptyLines(in.inputFor(arg(a, 2)), true)
		if sep == nil {
			s := ""
			if typ != "char" {
				s = " "
				if len(lines) > 0 && strings.Contains(lines[0], ",") {
					s = ","
				}
			}
			sep = &s
		}
		rows := make([]Value, len(lines))
		for i, line := range lines {
			var els []string
			if *sep == "" {
				for _, r := range line {
					els = append(els, string(r))
				}
			} else {
				for _, e := range strings.Split(line, *sep) {
					if len(trimSpace(e)) > 0 {
						els = append(els, e)
					}
				}
			}
			var row []Value
			for _, e := range els {
				switch typ {
				case "int":
					if f := jsParseInt(e); !math.IsNaN(f) {
						row = append(row, f)
					}
				case "float":
					if f := jsParseFloat(e); !math.IsNaN(f) {
						row = append(row, f)
					}
				case "word":
					row = append(row, trimSpace(e))
				default:
					row = append(row, e)
				}
			}
			rows[i] = newArr(row)
		}
		return newArr(rows)
	})
	d("input", func(in *Interp, a []Value) Value {
		if p := arg(a, 0); !isUndef(p) && truthy(p) {
			in.out.WriteString(jsString(p))
		}
		in.flush()
		if in.inputFile != "" {
			if in.inputLines == nil {
				in.inputLines = strings.Split(in.getInput(), "\n")
			}
			if in.inputIdx < len(in.inputLines) {
				l := in.inputLines[in.inputIdx]
				in.inputIdx++
				in.printLine(l)
				return l
			}
			return ""
		}
		if in.stdinR == nil {
			in.stdinR = newStdin()
		}
		line, _ := in.stdinR.ReadString('\n')
		return strings.TrimRight(line, "\r\n")
	})
	d("read_file", func(in *Interp, a []Value) Value {
		b, err := os.ReadFile(jsString(arg(a, 0)))
		if err != nil {
			throwf("Failed to read file: %s - %s", jsString(arg(a, 0)), err.Error())
		}
		return string(b)
	})
	d("write_file", func(in *Interp, a []Value) Value {
		if err := os.WriteFile(jsString(arg(a, 0)), []byte(jsString(arg(a, 1))), 0o644); err != nil {
			throwf("Failed to write file: %s - %s", jsString(arg(a, 0)), err.Error())
		}
		return true
	})
	d("file_exists", func(in *Interp, a []Value) Value {
		_, err := os.Stat(jsString(arg(a, 0)))
		return err == nil
	})

	// timing
	d("time", func(in *Interp, a []Value) Value { return float64(time.Now().UnixMilli()) / 1000 })
	d("clock", func(in *Interp, a []Value) Value { return time.Since(startTime).Seconds() })
	d("benchmark", func(in *Interp, a []Value) Value {
		fn := arg(a, 0)
		if !isCallable(fn) {
			throwf("benchmark() requires a function as first argument")
		}
		n := optNum(a, 1, 1)
		st := time.Now()
		for i := 0.0; i < n; i++ {
			in.call(fn, nil)
		}
		el := time.Since(st).Seconds()
		in.logMsg(fmt.Sprintf("Benchmark: %s iteration(s) took %.6fs (avg: %.6fs per call)", numStr(n), el, el/n))
		return el
	})
	in.setupAnimation()
}

func rangeBuiltin(a []Value) Value {
	start, end, step := arg(a, 0), arg(a, 1), arg(a, 2)
	if isUndef(step) {
		step = 1.0
	}
	for _, v := range []Value{start, end, step} {
		if _, ok := v.(*big.Int); ok {
			return bigintRange(start, end, step)
		}
	}
	s, e, st := toNum(start), toNum(end), toNum(step)
	if isUndef(end) {
		s, e = 0, toNum(start)
	}
	if st == 0 {
		throwf("range() step cannot be zero")
	}
	var out []Value
	if st > 0 {
		for i := s; i < e; i += st {
			out = append(out, i)
			if len(out) > 1<<27 {
				throwf("range() too large")
			}
		}
	} else {
		for i := s; i > e; i += st {
			out = append(out, i)
			if len(out) > 1<<27 {
				throwf("range() too large")
			}
		}
	}
	return newArr(out)
}

func bigintRange(start, end, step Value) Value {
	if isUndef(end) {
		start, end = 0.0, start
	}
	s, e, st := bigOperand(start), bigOperand(end), bigOperand(step)
	if st.Sign() == 0 {
		throwf("range() step cannot be zero")
	}
	var out []Value
	for i := new(big.Int).Set(s); (st.Sign() > 0 && i.Cmp(e) < 0) || (st.Sign() < 0 && i.Cmp(e) > 0); i = new(big.Int).Add(i, st) {
		out = append(out, i)
		if len(out) > 1<<26 {
			throwf("range() too large")
		}
	}
	return newArr(out)
}

func minMax(a []Value, isMin bool) Value {
	if len(a) == 1 { // min(array|set)
		switch c := a[0].(type) {
		case *Array:
			a = c.A
		case *Set:
			a = c.Values()
		}
	}
	anyBig := false
	for _, v := range a {
		if _, ok := v.(*big.Int); ok {
			anyBig = true
		}
	}
	if anyBig {
		var best *big.Int
		for _, v := range a {
			b := bigOperand(v)
			if best == nil || (isMin && b.Cmp(best) < 0) || (!isMin && b.Cmp(best) > 0) {
				best = b
			}
		}
		return best
	}
	res := math.Inf(1)
	if !isMin {
		res = math.Inf(-1)
	}
	for _, v := range a {
		f := toNum(v)
		if math.IsNaN(f) {
			return math.NaN()
		}
		if isMin && f < res || !isMin && f > res {
			res = f
		}
	}
	return res
}

func toBigInt(v Value) Value {
	switch x := v.(type) {
	case *big.Int:
		return x
	case float64:
		if isSafeInt(x) {
			return big.NewInt(int64(x))
		}
	case string:
		t := trimSpace(x)
		if b, ok := new(big.Int).SetString(strings.TrimPrefix(t, "+"), 10); ok && t != "" {
			return b
		}
	}
	throwf("bigint() requires an integer string or a safe integer")
	return nil
}

func (in *Interp) sortBuiltin(v, cmp Value) Value {
	if cmp == nil {
		cmp = Undef
	}
	switch x := v.(type) {
	case *Array:
		out := append([]Value(nil), x.A...)
		if isCallable(cmp) {
			sortWith(in, out, cmp)
		} else {
			type sk struct {
				s string
				v Value
			}
			ks := make([]sk, len(out))
			for i, v := range out {
				ks[i] = sk{jsString(v), v}
			}
			sort.SliceStable(ks, func(i, j int) bool { return ks[i].s < ks[j].s })
			for i := range ks {
				out[i] = ks[i].v
			}
		}
		return newArr(out)
	case *Map:
		if !isUndef(cmp) && !isCallable(cmp) {
			throwf("sort() comparator must be a function")
		}
		type kv struct{ k, v Value }
		var es []kv
		x.Each(func(k, v Value) bool { es = append(es, kv{k, v}); return true })
		if isUndef(cmp) && len(es) > 0 {
			_, firstStr := es[0].k.(string)
			for _, e := range es {
				_, isS := e.k.(string)
				ok := false
				if firstStr {
					ok = isS
				} else {
					switch kk := e.k.(type) {
					case float64:
						ok = !math.IsNaN(kk) && !math.IsInf(kk, 0)
					case *big.Int:
						ok = true
					}
				}
				if !ok {
					throwf("sort() requires map keys to be all finite numbers or all strings, or a comparator")
				}
			}
		}
		sort.SliceStable(es, func(i, j int) bool {
			if !isUndef(cmp) {
				r := in.call(cmp, []Value{newArr([]Value{es[i].k, es[i].v}), newArr([]Value{es[j].k, es[j].v})})
				f, ok := r.(float64)
				if b, isBig := r.(*big.Int); isBig {
					f, ok = float64(b.Sign()), true
				}
				if !ok || math.IsNaN(f) || math.IsInf(f, 0) {
					throwf("sort() map comparator must return a finite number")
				}
				return f < 0
			}
			return lessValues(es[i].k, es[j].k)
		})
		out := make([]Value, len(es))
		for i, e := range es {
			out[i] = newArr([]Value{e.k, e.v})
		}
		return newArr(out)
	}
	throwf("sort() requires an array or map")
	return nil
}
