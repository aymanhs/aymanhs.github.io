package main

import (
	"math"
	"math/big"
	"sort"
	"strings"
	"unicode/utf8"
	"unsafe"
)

// ---- rune-indexed string helpers (single-entry cache keeps loops O(1)) ----

var (
	rcPtr   *byte
	rcLen   int
	rcRunes []rune
	rcASCII bool
)

func strInfo(s string) (runes []rune, ascii bool) {
	if len(s) == 0 {
		return nil, true
	}
	p := unsafe.StringData(s)
	if p == rcPtr && len(s) == rcLen {
		return rcRunes, rcASCII
	}
	ascii = true
	for i := 0; i < len(s); i++ {
		if s[i] >= 0x80 {
			ascii = false
			break
		}
	}
	if !ascii {
		runes = []rune(s)
	}
	if len(s) > 64 {
		rcPtr, rcLen, rcRunes, rcASCII = p, len(s), runes, ascii
	}
	return runes, ascii
}

func strLen(s string) int {
	if len(s) < 64 {
		return utf8.RuneCountInString(s)
	}
	r, ascii := strInfo(s)
	if ascii {
		return len(s)
	}
	return len(r)
}

func strCharAt(s string, f float64) Value {
	if f < 0 || f != math.Trunc(f) {
		return Undef
	}
	i := int(f)
	r, ascii := strInfo(s)
	if ascii {
		if i < len(s) {
			return s[i : i+1]
		}
		return Undef
	}
	if i < len(r) {
		return string(r[i])
	}
	return Undef
}

// strSub returns runes [a,b) clamped.
func strSub(s string, a, b int) string {
	r, ascii := strInfo(s)
	n := len(s)
	if !ascii {
		n = len(r)
	}
	if a < 0 {
		a = 0
	}
	if b > n {
		b = n
	}
	if a >= b {
		return ""
	}
	if ascii {
		return s[a:b]
	}
	return string(r[a:b])
}

func clampIdx(f float64, n int) int {
	if math.IsNaN(f) {
		return 0
	}
	if f < 0 {
		f = 0
	}
	if f > float64(n) {
		f = float64(n)
	}
	return int(f)
}

// sliceBounds applies JS slice() semantics for [start,end) on length n.
func sliceBounds(n int, start, end Value) (int, int) {
	rel := func(v Value, def int) int {
		if isUndef(v) {
			return def
		}
		f := toNum(v)
		if math.IsNaN(f) {
			return 0
		}
		f = math.Trunc(f)
		if f < 0 {
			f += float64(n)
			if f < 0 {
				f = 0
			}
		}
		if f > float64(n) {
			f = float64(n)
		}
		return int(f)
	}
	a, b := rel(start, 0), rel(end, n)
	if a > b {
		b = a
	}
	return a, b
}

func jsSubstring(s string, start, end Value) string {
	n := strLen(s)
	a := clampIdx(toNum(start), n)
	b := n
	if !isUndef(end) {
		b = clampIdx(toNum(end), n)
	}
	if a > b {
		a, b = b, a
	}
	return strSub(s, a, b)
}

func jsIndexOf(s, sub string) int {
	i := strings.Index(s, sub)
	if i < 0 {
		return -1
	}
	return utf8.RuneCountInString(s[:i])
}

func jsSplit(s string, sep string) *Array {
	var parts []string
	if sep == "" {
		for _, r := range s {
			parts = append(parts, string(r))
		}
	} else {
		parts = strings.Split(s, sep)
	}
	out := make([]Value, len(parts))
	for i, p := range parts {
		out[i] = p
	}
	return newArr(out)
}

// localeCmp approximates ICU/localeCompare: case-insensitive first, lowercase before uppercase.
func localeCmp(a, b string) int {
	la, lb := strings.ToLower(a), strings.ToLower(b)
	if la != lb {
		if la < lb {
			return -1
		}
		return 1
	}
	if a == b {
		return 0
	}
	for i := 0; i < len(a) && i < len(b); i++ {
		if a[i] != b[i] {
			if a[i] > b[i] { // lowercase has the higher ASCII code
				return -1
			}
			return 1
		}
	}
	return 0
}

// ---- string methods: s.upper() etc. ----

func stringMember(s string, name string) Value {
	if name == "length" {
		return float64(strLen(s))
	}
	return nil // everything else goes through Interp.methods
}

// ---- array methods ----

// defaultCmp orders values for sort()/sorted() without a comparator: numbers (and BigInts) numerically,
// arrays element by element (recursively), Points by x, y, z; everything else by string value
// (so strings sort by code unit). Mixed kinds fall back to string order.
func defaultCmp(a, b Value, depth int) int {
	switch x := a.(type) {
	case float64, *big.Int:
		switch b.(type) {
		case float64, *big.Int:
			if lt, gt, ok := cmpValues(x, b); ok {
				if lt {
					return -1
				}
				if gt {
					return 1
				}
				return 0
			}
			// NaN sorts last
			_, aNaN := a.(float64)
			aNaN = aNaN && math.IsNaN(a.(float64))
			bf, bIsF := b.(float64)
			bNaN := bIsF && math.IsNaN(bf)
			switch {
			case aNaN && !bNaN:
				return 1
			case bNaN && !aNaN:
				return -1
			}
			return 0
		}
	case *Array:
		if y, ok := b.(*Array); ok && depth < maxCmpDepth {
			for i := 0; i < len(x.A) && i < len(y.A); i++ {
				if c := defaultCmp(x.A[i], y.A[i], depth+1); c != 0 {
					return c
				}
			}
			return len(x.A) - len(y.A)
		}
	case *Point:
		if y, ok := b.(*Point); ok {
			for _, d := range [3]float64{x.X - y.X, x.Y - y.Y, x.Z - y.Z} {
				if d < 0 {
					return -1
				} else if d > 0 {
					return 1
				}
			}
			return 0
		}
	}
	return strings.Compare(jsString(a), jsString(b))
}

func defaultSortArr(items []Value) {
	sort.SliceStable(items, func(i, j int) bool {
		a, b := items[i], items[j]
		if x, ok := a.(float64); ok {
			if y, ok := b.(float64); ok {
				return x < y
			}
		}
		return localeCmp(jsString(a), jsString(b)) < 0
	})
}

func cmpResult(v Value) float64 {
	if f, ok := v.(float64); ok {
		return f
	}
	if _, ok := v.(interface{}); ok {
		if bi, ok := v.(interface{ Sign() int }); ok {
			return float64(bi.Sign())
		}
	}
	f := toNum(v)
	if math.IsNaN(f) {
		return 0
	}
	return f
}

func sortWith(in *Interp, items []Value, fn Value) {
	args := make([]Value, 2)
	mergeSort(items, func(a, b Value) bool { // true when b must come before a
		args[0], args[1] = a, b
		return cmpResult(in.call(fn, args)) > 0
	})
}

// mergeSort is a stable top-down merge sort doing ~n log n comparisons (fewer user-callback
// calls than sort.SliceStable's insertion+symmerge). swap(a, b) reports whether b sorts before a.
func mergeSort(items []Value, swap func(a, b Value) bool) {
	if len(items) < 2 {
		return
	}
	buf := make([]Value, len(items))
	var rec func(lo, hi int)
	rec = func(lo, hi int) {
		if hi-lo < 2 {
			return
		}
		mid := (lo + hi) / 2
		rec(lo, mid)
		rec(mid, hi)
		if !swap(items[mid-1], items[mid]) {
			return // already ordered
		}
		i, j, k := lo, mid, lo
		for i < mid && j < hi {
			if swap(items[i], items[j]) {
				buf[k] = items[j]
				j++
			} else {
				buf[k] = items[i]
				i++
			}
			k++
		}
		k += copy(buf[k:], items[i:mid])
		copy(buf[k:], items[j:hi])
		copy(items[lo:hi], buf[lo:hi])
	}
	rec(0, len(items))
}

func needFn(name string, v Value) {
	if !isCallable(v) {
		throwf("%s() requires a function", name)
	}
}

func arrayMember(o *Array, name string) Value {
	m := func(fn func(in *Interp, a []Value) Value) Value { return method(name, fn) }
	switch name {
	case "length":
		return float64(len(o.A))
	case "push":
		return m(func(in *Interp, a []Value) Value { o.A = append(o.A, arg(a, 0)); return nil })
	case "popFront": // removes and returns the first element (undefined when empty)
		return m(func(in *Interp, a []Value) Value {
			if len(o.A) == 0 {
				return nil
			}
			v := o.A[0]
			o.A = append(o.A[:0], o.A[1:]...)
			return v
		})
	case "pop":
		return m(func(in *Interp, a []Value) Value {
			if len(o.A) == 0 {
				return nil
			}
			v := o.A[len(o.A)-1]
			o.A = o.A[:len(o.A)-1]
			return v
		})
	case "insert":
		return m(func(in *Interp, a []Value) Value {
			i := 0
			if f, ok := arg(a, 0).(float64); ok {
				i = int(math.Floor(f)) // JS splice semantics: negative counts from the end, clamped
			}
			if i < 0 {
				i = max(i+len(o.A), 0)
			}
			i = min(i, len(o.A))
			o.A = append(o.A, nil)
			copy(o.A[i+1:], o.A[i:])
			o.A[i] = arg(a, 1)
			return nil
		})
	case "remove": // by value; reports whether it was present
		return m(func(in *Interp, a []Value) Value {
			i := indexOfValue(o.A, arg(a, 0))
			if i >= 0 {
				o.A = append(o.A[:i], o.A[i+1:]...)
			}
			return i >= 0
		})
	case "reverse": // in place
		return m(func(in *Interp, a []Value) Value {
			for i, j := 0, len(o.A)-1; i < j; i, j = i+1, j-1 {
				o.A[i], o.A[j] = o.A[j], o.A[i]
			}
			return nil
		})
	case "sort": // in place; sorted() returns a copy
		return m(func(in *Interp, a []Value) Value {
			o.A = in.sortBuiltin(o, arg(a, 0)).(*Array).A
			return nil
		})
	case "clear":
		return m(func(in *Interp, a []Value) Value { o.A = o.A[:0]; return nil })
	case "concat":
		return m(func(in *Interp, a []Value) Value {
			out := append([]Value(nil), o.A...)
			if other, ok := arg(a, 0).(*Array); ok {
				return newArr(append(out, other.A...))
			}
			return newArr(append(out, arg(a, 0)))
		})
	case "removeAt":
		return m(func(in *Interp, a []Value) Value {
			i := 0
			if f, ok := arg(a, 0).(float64); ok {
				i = int(math.Floor(f))
			}
			return arrRemoveAt(o, i)
		})
	case "map":
		return m(func(in *Interp, a []Value) Value {
			needFn("map", arg(a, 0))
			out := make([]Value, len(o.A))
			for i := 0; i < len(o.A); i++ {
				out[i] = in.call(a[0], []Value{o.A[i]})
			}
			return newArr(out)
		})
	case "filter":
		return m(func(in *Interp, a []Value) Value {
			needFn("filter", arg(a, 0))
			var out []Value
			for i := 0; i < len(o.A); i++ {
				if truthy(in.call(a[0], []Value{o.A[i]})) {
					out = append(out, o.A[i])
				}
			}
			return newArr(out)
		})
	case "reduce":
		return m(func(in *Interp, a []Value) Value {
			needFn("reduce", arg(a, 0))
			i := 0
			var acc Value
			if len(a) > 1 && !isUndef(a[1]) {
				acc = a[1]
			} else {
				if len(o.A) == 0 {
					throwf("Reduce of empty array with no initial value")
				}
				acc, i = o.A[0], 1
			}
			for ; i < len(o.A); i++ {
				acc = in.call(a[0], []Value{acc, o.A[i]})
			}
			return acc
		})
	case "forEach":
		return m(func(in *Interp, a []Value) Value {
			needFn("forEach", arg(a, 0))
			for i := 0; i < len(o.A); i++ {
				in.call(a[0], []Value{o.A[i]})
			}
			return nil
		})
	case "find":
		return m(func(in *Interp, a []Value) Value {
			needFn("find", arg(a, 0))
			for i := 0; i < len(o.A); i++ {
				if truthy(in.call(a[0], []Value{o.A[i]})) {
					return o.A[i]
				}
			}
			return nil
		})
	case "some":
		return m(func(in *Interp, a []Value) Value {
			needFn("some", arg(a, 0))
			for i := 0; i < len(o.A); i++ {
				if truthy(in.call(a[0], []Value{o.A[i]})) {
					return true
				}
			}
			return false
		})
	case "every":
		return m(func(in *Interp, a []Value) Value {
			needFn("every", arg(a, 0))
			for i := 0; i < len(o.A); i++ {
				if !truthy(in.call(a[0], []Value{o.A[i]})) {
					return false
				}
			}
			return true
		})
	}
	return nil
}

func reversed(a []Value) []Value {
	out := make([]Value, len(a))
	for i, v := range a {
		out[len(a)-1-i] = v
	}
	return out
}

func joinValues(a []Value, sep string) string {
	parts := make([]string, len(a))
	for i, e := range a {
		if isNullish(e) {
			parts[i] = ""
		} else {
			parts[i] = jsString(e)
		}
	}
	return strings.Join(parts, sep)
}

func arrRemoveAt(o *Array, i int) Value {
	if i < 0 {
		i += len(o.A)
		if i < 0 {
			i = 0
		}
	}
	if i >= len(o.A) {
		return nil
	}
	v := o.A[i]
	o.A = append(o.A[:i], o.A[i+1:]...)
	return v
}

func arrDiff(a, b []Value) []Value {
	set := NewMap()
	for _, v := range b {
		set.Set(v, true)
	}
	var out []Value
	for _, v := range a {
		if !set.Has(v) {
			out = append(out, v)
		}
	}
	return out
}

func arrIntersect(a, b []Value) []Value {
	set2 := NewMap()
	for _, v := range b {
		set2.Set(v, true)
	}
	var out []Value
	for _, v := range valueSetKeys(a) {
		if set2.Has(v) {
			out = append(out, v)
		}
	}
	return out
}
