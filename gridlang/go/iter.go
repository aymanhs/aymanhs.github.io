package main

// Iter is a lazy, single-use sequence (permutations/combinations). It works in for loops
// and has a few lazy consumers: map, filter, first, count, any, all, sum, min, max, toArray.
type Iter struct {
	next func() (Value, bool)
}

func iterSource(v Value, what string) []Value {
	if it, ok := v.(*Iter); ok {
		return it.drain()
	}
	vals, ok := seqValues(v)
	if !ok {
		throwf("%s requires an array or Set", what)
	}
	return append([]Value(nil), vals...)
}

// toIter turns any iterable (array, Set, string, Grid rows, Iter) into a lazy Iter.
func toIter(v Value, what string) *Iter {
	switch o := v.(type) {
	case *Iter:
		return o
	case *Array:
		i := 0
		return &Iter{func() (Value, bool) {
			if i >= len(o.A) {
				return nil, false
			}
			i++
			return o.A[i-1], true
		}}
	case *Set:
		return toIter(newArr(o.Values()), what)
	case *Grid:
		return toIter(&Array{A: o.Data}, what)
	case string:
		rs := []rune(o)
		i := 0
		return &Iter{func() (Value, bool) {
			if i >= len(rs) {
				return nil, false
			}
			i++
			return string(rs[i-1]), true
		}}
	}
	throwf("%s requires an array, Set, string or iterator", what)
	return nil
}

func (it *Iter) drain() []Value {
	var out []Value
	for v, ok := it.next(); ok; v, ok = it.next() {
		out = append(out, v)
	}
	return out
}

func newWindowIter(src *Iter, n int) *Iter {
	if n < 1 {
		throwf("windows(n) requires n >= 1")
	}
	var buf []Value
	return &Iter{func() (Value, bool) {
		for len(buf) < n {
			v, ok := src.next()
			if !ok {
				return nil, false
			}
			buf = append(buf, v)
		}
		out := newArr(append([]Value(nil), buf...))
		buf = buf[1:]
		return out, true
	}}
}

func newChunkIter(src *Iter, n int) *Iter {
	if n < 1 {
		throwf("chunks(n) requires n >= 1")
	}
	return &Iter{func() (Value, bool) {
		var out []Value
		for len(out) < n {
			v, ok := src.next()
			if !ok {
				break
			}
			out = append(out, v)
		}
		if len(out) == 0 {
			return nil, false
		}
		return newArr(out), true
	}}
}

func newEnumIter(src *Iter, start int) *Iter {
	i := start
	return &Iter{func() (Value, bool) {
		v, ok := src.next()
		if !ok {
			return nil, false
		}
		i++
		return newArr([]Value{float64(i - 1), v}), true
	}}
}

func iterLen(a []Value, i int, def int) int {
	if v := arg(a, i); !isUndef(v) && v != nil {
		return int(toNum(v))
	}
	return def
}

// newPermIter yields every ordering of r items (itertools.permutations order).
func newPermIter(pool []Value, r int) *Iter {
	n := len(pool)
	if r < 0 || r > n {
		return &Iter{func() (Value, bool) { return nil, false }}
	}
	idx := make([]int, n)
	for i := range idx {
		idx[i] = i
	}
	cyc := make([]int, r)
	for i := range cyc {
		cyc[i] = n - i
	}
	started, done := false, false
	emit := func() Value {
		out := make([]Value, r)
		for i := 0; i < r; i++ {
			out[i] = pool[idx[i]]
		}
		return newArr(out)
	}
	return &Iter{func() (Value, bool) {
		if done {
			return nil, false
		}
		if !started {
			started = true
			return emit(), true
		}
		for i := r - 1; i >= 0; i-- {
			cyc[i]--
			if cyc[i] == 0 {
				tmp := idx[i]
				copy(idx[i:], idx[i+1:])
				idx[n-1] = tmp
				cyc[i] = n - i
			} else {
				j := n - cyc[i]
				idx[i], idx[j] = idx[j], idx[i]
				return emit(), true
			}
		}
		done = true
		return nil, false
	}}
}

// newCombIter yields every r-subset in index order (itertools.combinations order).
func newCombIter(pool []Value, r int) *Iter {
	n := len(pool)
	if r < 0 || r > n {
		return &Iter{func() (Value, bool) { return nil, false }}
	}
	idx := make([]int, r)
	for i := range idx {
		idx[i] = i
	}
	started, done := false, false
	emit := func() Value {
		out := make([]Value, r)
		for i, k := range idx {
			out[i] = pool[k]
		}
		return newArr(out)
	}
	return &Iter{func() (Value, bool) {
		if done {
			return nil, false
		}
		if !started {
			started = true
			return emit(), true
		}
		i := r - 1
		for i >= 0 && idx[i] == i+n-r {
			i--
		}
		if i < 0 {
			done = true
			return nil, false
		}
		idx[i]++
		for j := i + 1; j < r; j++ {
			idx[j] = idx[j-1] + 1
		}
		return emit(), true
	}}
}

// newProdIter yields the cartesian product of pools, last pool varying fastest (itertools.product order).
func newProdIter(pools [][]Value) *Iter {
	for _, p := range pools {
		if len(p) == 0 {
			return &Iter{func() (Value, bool) { return nil, false }}
		}
	}
	n := len(pools)
	idx := make([]int, n)
	started, done := false, false
	emit := func() Value {
		out := make([]Value, n)
		for i, k := range idx {
			out[i] = pools[i][k]
		}
		return newArr(out)
	}
	return &Iter{func() (Value, bool) {
		if done {
			return nil, false
		}
		if !started {
			started = true
			return emit(), true
		}
		i := n - 1
		for i >= 0 {
			idx[i]++
			if idx[i] < len(pools[i]) {
				break
			}
			idx[i] = 0
			i--
		}
		if i < 0 {
			done = true
			return nil, false
		}
		return emit(), true
	}}
}

func (it *Iter) member(in *Interp, prop string) Value {
	m := func(fn func(in *Interp, a []Value) Value) Value { return method(prop, fn) }
	switch prop {
	case "toArray":
		return m(func(in *Interp, a []Value) Value { return newArr(it.drain()) })
	case "count", "len":
		return m(func(in *Interp, a []Value) Value {
			n := 0.0
			for _, ok := it.next(); ok; _, ok = it.next() {
				n++
			}
			return n
		})
	case "first":
		return m(func(in *Interp, a []Value) Value {
			if v, ok := it.next(); ok {
				return v
			}
			return nil
		})
	case "last":
		return m(func(in *Interp, a []Value) Value {
			var last Value
			for v, ok := it.next(); ok; v, ok = it.next() {
				last = v
			}
			return last
		})
	case "map":
		return m(func(in *Interp, a []Value) Value {
			fn := arg(a, 0)
			return &Iter{func() (Value, bool) {
				v, ok := it.next()
				if !ok {
					return nil, false
				}
				return in.call(fn, []Value{v}), true
			}}
		})
	case "filter":
		return m(func(in *Interp, a []Value) Value {
			fn := arg(a, 0)
			return &Iter{func() (Value, bool) {
				for v, ok := it.next(); ok; v, ok = it.next() {
					if truthy(in.call(fn, []Value{v})) {
						return v, true
					}
				}
				return nil, false
			}}
		})
	case "take":
		return m(func(in *Interp, a []Value) Value {
			left := int(toNum(arg(a, 0)))
			return &Iter{func() (Value, bool) {
				if left <= 0 {
					return nil, false
				}
				left--
				return it.next()
			}}
		})
	case "skip":
		return m(func(in *Interp, a []Value) Value {
			left := int(toNum(arg(a, 0)))
			return &Iter{func() (Value, bool) {
				for ; left > 0; left-- {
					if _, ok := it.next(); !ok {
						return nil, false
					}
				}
				return it.next()
			}}
		})
	case "takeWhile":
		return m(func(in *Interp, a []Value) Value {
			fn := arg(a, 0)
			done := false
			return &Iter{func() (Value, bool) {
				if done {
					return nil, false
				}
				v, ok := it.next()
				if !ok || !truthy(in.call(fn, []Value{v})) {
					done = true
					return nil, false
				}
				return v, true
			}}
		})
	case "skipWhile":
		return m(func(in *Interp, a []Value) Value {
			fn := arg(a, 0)
			skipping := true
			return &Iter{func() (Value, bool) {
				for {
					v, ok := it.next()
					if !ok {
						return nil, false
					}
					if skipping && truthy(in.call(fn, []Value{v})) {
						continue
					}
					skipping = false
					return v, true
				}
			}}
		})
	case "enumerate":
		return m(func(in *Interp, a []Value) Value { return newEnumIter(it, 0) })
	case "windows":
		return m(func(in *Interp, a []Value) Value { return newWindowIter(it, int(toNum(arg(a, 0)))) })
	case "chunks":
		return m(func(in *Interp, a []Value) Value { return newChunkIter(it, int(toNum(arg(a, 0)))) })
	case "zip":
		return m(func(in *Interp, a []Value) Value {
			srcs := []*Iter{it}
			for _, o := range a {
				srcs = append(srcs, toIter(o, "zip"))
			}
			return &Iter{func() (Value, bool) {
				out := make([]Value, len(srcs))
				for i, s := range srcs {
					v, ok := s.next()
					if !ok {
						return nil, false
					}
					out[i] = v
				}
				return newArr(out), true
			}}
		})
	case "chain":
		return m(func(in *Interp, a []Value) Value {
			srcs := []*Iter{it}
			for _, o := range a {
				srcs = append(srcs, toIter(o, "chain"))
			}
			k := 0
			return &Iter{func() (Value, bool) {
				for k < len(srcs) {
					if v, ok := srcs[k].next(); ok {
						return v, true
					}
					k++
				}
				return nil, false
			}}
		})
	case "forEach":
		return m(func(in *Interp, a []Value) Value {
			fn := arg(a, 0)
			for v, ok := it.next(); ok; v, ok = it.next() {
				in.call(fn, []Value{v})
			}
			return nil
		})
	case "reduce":
		return m(func(in *Interp, a []Value) Value {
			fn := arg(a, 0)
			var acc Value
			have := false
			if len(a) > 1 {
				acc, have = a[1], true
			}
			for v, ok := it.next(); ok; v, ok = it.next() {
				if !have {
					acc, have = v, true
					continue
				}
				acc = in.call(fn, []Value{acc, v})
			}
			return acc
		})
	case "find":
		return m(func(in *Interp, a []Value) Value {
			fn := arg(a, 0)
			for v, ok := it.next(); ok; v, ok = it.next() {
				if truthy(in.call(fn, []Value{v})) {
					return v
				}
			}
			return nil
		})
	case "contains":
		return m(func(in *Interp, a []Value) Value {
			for v, ok := it.next(); ok; v, ok = it.next() {
				if equalValues(v, arg(a, 0)) {
					return true
				}
			}
			return false
		})
	case "any", "all":
		return m(func(in *Interp, a []Value) Value {
			fn := arg(a, 0)
			want := prop == "any"
			for v, ok := it.next(); ok; v, ok = it.next() {
				t := truthy(v)
				if !isUndef(fn) && fn != nil {
					t = truthy(in.call(fn, []Value{v}))
				}
				if t == want {
					return want
				}
			}
			return !want
		})
	case "sum":
		return m(func(in *Interp, a []Value) Value {
			var total Value = 0.0
			for v, ok := it.next(); ok; v, ok = it.next() {
				total = arith("+", total, v)
			}
			return total
		})
	case "min", "max":
		return m(func(in *Interp, a []Value) Value {
			var best Value
			have := false
			for v, ok := it.next(); ok; v, ok = it.next() {
				if !have || (prop == "min" && defaultCmp(v, best, 0) < 0) || (prop == "max" && defaultCmp(v, best, 0) > 0) {
					best, have = v, true
				}
			}
			return best
		})
	}
	// any other array method (sorted, join, reversed, slice, ...) works eagerly on the drained items
	if _, ok := in.methods[prop]; ok {
		return m(func(in *Interp, a []Value) Value {
			return in.call(in.ufcs(newArr(it.drain()), prop), a)
		})
	}
	return nil
}

func (in *Interp) installIter() {
	d := in.def
	d("permutations", func(in *Interp, a []Value) Value {
		pool := iterSource(arg(a, 0), "permutations")
		return newPermIter(pool, iterLen(a, 1, len(pool)))
	})
	// a.product(b, c, ...) = cartesian product; a.product(n) = a x a x ... (n times)
	d("product", func(in *Interp, a []Value) Value {
		first := iterSource(arg(a, 0), "product")
		pools := [][]Value{first}
		if len(a) == 2 {
			if n, ok := a[1].(float64); ok {
				if n < 0 {
					throwf("product(n) requires n >= 0")
				}
				pools = nil
				for i := 0; i < int(n); i++ {
					pools = append(pools, first)
				}
				return newProdIter(pools)
			}
		}
		for _, o := range a[1:] {
			pools = append(pools, iterSource(o, "product"))
		}
		return newProdIter(pools)
	})
	d("windows", func(in *Interp, a []Value) Value {
		return newWindowIter(toIter(arg(a, 0), "windows"), int(toNum(arg(a, 1))))
	})
	d("chunks", func(in *Interp, a []Value) Value {
		return newChunkIter(toIter(arg(a, 0), "chunks"), int(toNum(arg(a, 1))))
	})
	d("enumerate", func(in *Interp, a []Value) Value { return newEnumIter(toIter(arg(a, 0), "enumerate"), 0) })
	d("cycle", func(in *Interp, a []Value) Value {
		pool := iterSource(arg(a, 0), "cycle")
		i := 0
		return &Iter{func() (Value, bool) {
			if len(pool) == 0 {
				return nil, false
			}
			v := pool[i%len(pool)]
			i++
			return v, true
		}}
	})
	// iterate(seed, fn): seed, fn(seed), fn(fn(seed)), ... (infinite; use take/takeWhile/first/find)
	d("iterate", func(in *Interp, a []Value) Value {
		cur, fn := arg(a, 0), arg(a, 1)
		started := false
		return &Iter{func() (Value, bool) {
			if !started {
				started = true
				return cur, true
			}
			cur = in.call(fn, []Value{cur})
			return cur, true
		}}
	})
	d("combinations", func(in *Interp, a []Value) Value {
		pool := iterSource(arg(a, 0), "combinations")
		if isUndef(arg(a, 1)) {
			throwf("combinations(k) requires k")
		}
		return newCombIter(pool, iterLen(a, 1, 0))
	})
}
