package main

import (
	"crypto/md5"
	"fmt"
	"math"
	"math/big"
	"strconv"
	"strings"
)

// Additions beyond the JS port: sum, divmod, toBase, int(s, base), ints, words, reach (see search.go).

// seqValues returns the elements of an array or set (nil, false otherwise).
func seqValues(v Value) ([]Value, bool) {
	switch c := v.(type) {
	case *Array:
		return c.A, true
	case *Set:
		return c.Values(), true
	case *Iter:
		return c.drain(), true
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
	in.installIter()
	// m.get(k, default): the value, or default (null when omitted) if k is absent; also arr.get(i, default).
	d("get", func(in *Interp, a []Value) Value {
		var def Value
		if len(a) > 2 {
			def = a[2]
		}
		switch o := arg(a, 0).(type) {
		case *Map:
			if v, ok := o.Lookup(arg(a, 1)); ok && !isUndef(v) {
				return v
			}
			return def
		case *Array:
			if v := in.indexGet(o, arg(a, 1)); !isUndef(v) {
				return v
			}
			return def
		}
		throwf("get() requires a map or array")
		return nil
	})
	// m.set(k, default): returns the value for k, first storing default if k is absent (setdefault).
	d("set", func(in *Interp, a []Value) Value {
		o, ok := arg(a, 0).(*Map)
		if !ok {
			throwf("set() requires a map")
		}
		if v, ok := o.Lookup(arg(a, 1)); ok && !isUndef(v) {
			return v
		}
		var def Value
		if len(a) > 2 {
			def = a[2]
		}
		o.Set(arg(a, 1), def)
		return def
	})
	pad := func(start bool) func(in *Interp, a []Value) Value {
		return func(in *Interp, a []Value) Value {
			s, ok := arg(a, 0).(string)
			if !ok {
				throwf("padStart/padEnd require a string")
			}
			n := int(toNum(arg(a, 1)))
			ch := " "
			if len(a) > 2 && !isUndef(a[2]) {
				ch = jsString(a[2])
			}
			missing := n - strLen(s)
			if missing <= 0 || ch == "" {
				return s
			}
			if missing > 1<<26 {
				throwf("Invalid string length")
			}
			fill := []rune(strings.Repeat(ch, missing/len([]rune(ch))+1))[:missing]
			if start {
				return string(fill) + s
			}
			return s + string(fill)
		}
	}
	d("padStart", pad(true))
	d("padEnd", pad(false))
	// hash.md5(str): 32-char lowercase hex digest of the UTF-8 bytes
	hash := NewMap()
	hash.Set("md5", &Builtin{Name: "md5", Fn: func(in *Interp, a []Value) Value {
		s, ok := arg(a, 0).(string)
		if !ok {
			throwf("hash.md5() requires a string")
		}
		return fmt.Sprintf("%x", md5.Sum([]byte(s)))
	}})
	in.setGlobal("hash", hash)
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
	requireNums := func(name string, vals ...Value) {
		for _, v := range vals {
			switch v.(type) {
			case float64, *big.Int:
			default:
				throwf("%s() requires numbers", name)
			}
		}
	}
	bigToF := func(v Value) float64 {
		if b, ok := v.(*big.Int); ok {
			f, _ := new(big.Float).SetInt(b).Float64()
			return f
		}
		return v.(float64)
	}
	d("clamp", func(in *Interp, a []Value) Value {
		requireNums("clamp", arg(a, 0), arg(a, 1), arg(a, 2))
		return minMax([]Value{minMax([]Value{a[0], a[1]}, false), a[2]}, true)
	})
	d("lerp", func(in *Interp, a []Value) Value {
		requireNums("lerp", arg(a, 0), arg(a, 1), arg(a, 2))
		s, e, t := bigToF(a[0]), bigToF(a[1]), bigToF(a[2])
		return s + (e-s)*t
	})
	d("sign", func(in *Interp, a []Value) Value {
		requireNums("sign", arg(a, 0))
		f := bigToF(a[0])
		if f == 0 || math.IsNaN(f) {
			return f
		}
		return math.Copysign(1, f)
	})
	d("mod", func(in *Interp, a []Value) Value {
		x, y := arg(a, 0), arg(a, 1)
		if bx, ok := x.(*big.Int); ok {
			return new(big.Int).Mod(bx, bigOperand(y))
		}
		fx, fy := toNum(x), toNum(y)
		return fx - math.Floor(fx/fy)*fy
	})
	d("gcd", func(in *Interp, a []Value) Value {
		x := integerArgs("gcd", arg(a, 0), arg(a, 1))
		return integerResult(new(big.Int).GCD(nil, nil, new(big.Int).Abs(x[0]), new(big.Int).Abs(x[1])), a[0], a[1])
	})
	d("lcm", func(in *Interp, a []Value) Value {
		x := integerArgs("lcm", arg(a, 0), arg(a, 1))
		g := new(big.Int).GCD(nil, nil, new(big.Int).Abs(x[0]), new(big.Int).Abs(x[1]))
		r := new(big.Int)
		if g.Sign() != 0 {
			r.Div(x[0], g)
			r.Mul(r, x[1])
		}
		return integerResult(r.Abs(r), a[0], a[1])
	})
	d("digits", func(in *Interp, a []Value) Value {
		x := integerArgs("digits", arg(a, 0))
		s := new(big.Int).Abs(x[0]).String()
		out := make([]Value, len(s))
		for i := range s {
			out[i] = float64(s[i] - '0')
		}
		return newArr(out)
	})
	d("toBase", func(in *Interp, a []Value) Value {
		base := int(toNum(arg(a, 1)))
		if base < 2 || base > 36 {
			throwf("toBase() base must be between 2 and 36")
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
}
