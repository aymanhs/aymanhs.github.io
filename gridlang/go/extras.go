package main

import (
	"math"
	"math/big"
	"strconv"
	"strings"
)

// Additions beyond the JS port: sum, divmod, to_base, int(s, base), ints, words, reach.

// seqValues returns the elements of an array or set (nil, false otherwise).
func seqValues(v Value) ([]Value, bool) {
	switch c := v.(type) {
	case *Array:
		return c.A, true
	case *Set:
		return c.Values(), true
	}
	return nil, false
}

func parseBase(s string, base int) Value {
	if base < 2 || base > 36 {
		throwf("int() base must be between 2 and 36")
	}
	s = strings.ToLower(trimSpace(s))
	neg := strings.HasPrefix(s, "-")
	s = strings.TrimLeft(s, "+-")
	n, err := strconv.ParseUint(s, base, 64)
	if err != nil {
		return 0.0
	}
	f := float64(n)
	if neg {
		f = -f
	}
	return f
}

func (in *Interp) installExtras() {
	d := in.def
	d("sum", func(in *Interp, a []Value) Value {
		vals, ok := seqValues(arg(a, 0))
		if !ok {
			vals = a
		}
		var total Value = 0.0
		for _, v := range vals {
			total = arith("+", total, v)
		}
		return total
	})
	d("divmod", func(in *Interp, a []Value) Value {
		x, y := arg(a, 0), arg(a, 1)
		if bx, ok := x.(*big.Int); ok {
			by := bigOperand(y)
			q, r := new(big.Int).DivMod(bx, by, new(big.Int))
			return newArr([]Value{q, r})
		}
		fx, fy := toNum(x), toNum(y)
		q := math.Floor(fx / fy)
		return newArr([]Value{q, fx - q*fy})
	})
	d("to_base", func(in *Interp, a []Value) Value {
		base := int(toNum(arg(a, 1)))
		if base < 2 || base > 36 {
			throwf("to_base() base must be between 2 and 36")
		}
		if b, ok := arg(a, 0).(*big.Int); ok {
			return b.Text(base)
		}
		return strconv.FormatInt(int64(toNum(arg(a, 0))), base)
	})
	d("ints", func(in *Interp, a []Value) Value {
		s := jsString(arg(a, 0))
		var out []Value
		for i := 0; i < len(s); {
			c := s[i]
			if c >= '0' && c <= '9' {
				st := i
				if st > 0 && s[st-1] == '-' {
					st--
				}
				for i < len(s) && s[i] >= '0' && s[i] <= '9' {
					i++
				}
				f, _ := strconv.ParseFloat(s[st:i], 64)
				out = append(out, f)
			} else {
				i++
			}
		}
		return newArr(out)
	})
	d("words", func(in *Interp, a []Value) Value {
		var out []Value
		for _, w := range strings.Fields(jsString(arg(a, 0))) {
			out = append(out, w)
		}
		return newArr(out)
	})
	// any/all(coll[, pred]): pred defaults to truthiness.
	anyAll := func(name string, wantAny bool) {
		d(name, func(in *Interp, a []Value) Value {
			vals, ok := seqValues(arg(a, 0))
			if !ok {
				throwf("%s() requires an array or set", name)
			}
			pred := arg(a, 1)
			for _, v := range vals {
				var r bool
				if isUndef(pred) {
					r = truthy(v)
				} else {
					r = truthy(in.call(pred, []Value{v}))
				}
				if r == wantAny {
					return wantAny
				}
			}
			return !wantAny
		})
	}
	anyAll("any", true)
	anyAll("all", false)
	// zip(a, b, ...) -> array of tuples, as long as the shortest input.
	d("zip", func(in *Interp, a []Value) Value {
		var cols [][]Value
		n := -1
		for _, x := range a {
			vals, ok := seqValues(x)
			if !ok {
				throwf("zip() requires arrays or sets")
			}
			cols = append(cols, vals)
			if n < 0 || len(vals) < n {
				n = len(vals)
			}
		}
		out := make([]Value, 0, max(n, 0))
		for i := 0; i < n; i++ {
			row := make([]Value, len(cols))
			for j, c := range cols {
				row[j] = c[i]
			}
			out = append(out, newArr(row))
		}
		return newArr(out)
	})
	// reach(starts, next[, maxDepth]) -> Map state -> steps, in BFS order.
	// next(state) returns an array of neighbour states. States use map-key
	// equality: numbers, strings, Points, arrays (by contents). A lone array
	// start must be wrapped: reach([[0, 0]], next).
	d("reach", func(in *Interp, a []Value) Value {
		starts, ok := seqValues(arg(a, 0))
		if !ok {
			starts = []Value{arg(a, 0)}
		}
		fn := arg(a, 1)
		maxDepth := math.Inf(1)
		if f, ok := arg(a, 2).(float64); ok {
			maxDepth = f
		}
		dist := NewMap()
		var frontier []Value
		for _, s := range starts {
			if !dist.Has(s) {
				dist.Set(s, 0.0)
				frontier = append(frontier, s)
			}
		}
		for depth := 1.0; len(frontier) > 0 && depth <= maxDepth; depth++ {
			var nxt []Value
			for _, v := range frontier {
				ns, ok := seqValues(in.call(fn, []Value{v}))
				if !ok {
					throwf("reach() next function must return an array")
				}
				for _, n := range ns {
					if !dist.Has(n) {
						dist.Set(n, depth)
						nxt = append(nxt, n)
					}
				}
			}
			frontier = nxt
		}
		return dist
	})
}
