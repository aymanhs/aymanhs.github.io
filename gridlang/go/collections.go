package main

import (
	"fmt"
	"math"
	"math/big"
	"sort"
	"strconv"
	"strings"
)

// ---- Map (JS PointMap semantics: insertion ordered, Points by value,
// integer-valued numbers and BigInts share keys) ----

type pointKey struct{ x, y, z float64 }
type bigKey string
type nilKey struct{}
type undefKey struct{}
type nanKey struct{}

// arrKey is the canonical value key of an array (see arrayKey).
type arrKey string

func mkey(v Value) any {
	switch x := v.(type) {
	case nil:
		return nilKey{}
	case undefinedT:
		return undefKey{}
	case *Point:
		return pointKey{x.X + 0, x.Y + 0, x.Z + 0}
	case float64:
		if math.IsNaN(x) {
			return nanKey{}
		}
		if !math.IsInf(x, 0) && x == math.Trunc(x) {
			if math.Abs(x) < 9.2e18 {
				return int64(x)
			}
			bf, _ := new(big.Float).SetFloat64(x).Int(nil)
			return bigKey(bf.String())
		}
		return x
	case *big.Int:
		if x.IsInt64() {
			return x.Int64()
		}
		return bigKey(x.String())
	case *Array:
		return arrayKey(x)
	}
	return v // string, bool, pointers (identity)
}

const maxKeyDepth = 64

// arrayKey builds the canonical key of an array used as a Map/Set key: arrays
// with equal contents (recursively, with the same number/bigint/Point key
// semantics as scalar keys) produce the same key. The key is snapshotted when an
// entry is stored, so mutating a key array later does not corrupt the Map.
// Elements that are keyed by identity (maps, sets, functions...) contribute
// their address; the stored key array keeps them alive.
func arrayKey(a *Array) arrKey {
	var sb strings.Builder
	writeKey(&sb, a, 0)
	return arrKey(sb.String())
}

func writeKey(sb *strings.Builder, v Value, depth int) {
	if depth > maxKeyDepth {
		throwf("Array key is nested too deeply (cyclic array?)")
	}
	if a, ok := v.(*Array); ok {
		sb.WriteByte('[')
		for _, e := range a.A {
			writeKey(sb, e, depth+1)
		}
		sb.WriteByte(']')
		return
	}
	switch k := mkey(v).(type) {
	case nilKey:
		sb.WriteString("n;")
	case undefKey:
		sb.WriteString("u;")
	case nanKey:
		sb.WriteString("N;")
	case int64:
		sb.WriteByte('i')
		sb.WriteString(strconv.FormatInt(k, 10))
		sb.WriteByte(';')
	case bigKey:
		sb.WriteByte('i')
		sb.WriteString(string(k))
		sb.WriteByte(';')
	case float64:
		sb.WriteByte('d')
		sb.WriteString(strconv.FormatFloat(k, 'g', -1, 64))
		sb.WriteByte(';')
	case pointKey:
		sb.WriteString("p" + strconv.FormatFloat(k.x, 'g', -1, 64) + "," +
			strconv.FormatFloat(k.y, 'g', -1, 64) + "," + strconv.FormatFloat(k.z, 'g', -1, 64) + ";")
	case string:
		sb.WriteString("s" + strconv.Itoa(len(k)) + ":" + k)
	case bool:
		if k {
			sb.WriteString("b1;")
		} else {
			sb.WriteString("b0;")
		}
	default:
		sb.WriteString(fmt.Sprintf("o%p;", k))
	}
}

type mapEntry struct {
	k, v Value
	key  any // mkey(k) snapshotted at insertion (arrays may be mutated later)
	dead bool
}

type Map struct {
	idx    map[any]int
	ents   []mapEntry
	live   int
	HasDef bool
	Def    Value
}

func NewMap() *Map { return &Map{idx: map[any]int{}} }

func (m *Map) Len() int { return m.live }

func (m *Map) Has(k Value) bool { _, ok := m.idx[mkey(k)]; return ok }

// Get returns the stored value or Undef; applies the default factory if any.
func (m *Map) Get(in *Interp, k Value) Value {
	if i, ok := m.idx[mkey(k)]; ok {
		return m.ents[i].v
	}
	if m.HasDef {
		var v Value = m.Def
		if isCallable(m.Def) {
			v = in.call(m.Def, []Value{k})
		}
		m.Set(k, v)
		return v
	}
	return nil // missing key reads as null
}

// Lookup is Get without default-factory side effects.
func (m *Map) Lookup(k Value) (Value, bool) {
	if i, ok := m.idx[mkey(k)]; ok {
		return m.ents[i].v, true
	}
	return Undef, false
}

func (m *Map) Set(k, v Value) {
	key := mkey(k)
	if i, ok := m.idx[key]; ok {
		m.ents[i].v = v
		return
	}
	m.idx[key] = len(m.ents)
	m.ents = append(m.ents, mapEntry{k: k, v: v, key: key})
	m.live++
}

func (m *Map) Delete(k Value) bool {
	key := mkey(k)
	i, ok := m.idx[key]
	if !ok {
		return false
	}
	delete(m.idx, key)
	m.ents[i] = mapEntry{dead: true}
	m.live--
	if len(m.ents) > 32 && m.live*2 < len(m.ents) {
		m.compact()
	}
	return true
}

func (m *Map) compact() {
	n := make([]mapEntry, 0, m.live)
	for _, e := range m.ents {
		if !e.dead {
			m.idx[e.key] = len(n)
			n = append(n, e)
		}
	}
	m.ents = n
}

func (m *Map) Clear() { m.idx = map[any]int{}; m.ents = nil; m.live = 0 }

// Each iterates a snapshot-safe view; return false to stop.
func (m *Map) Each(fn func(k, v Value) bool) {
	ents := m.ents
	for i := 0; i < len(ents); i++ {
		if ents[i].dead {
			continue
		}
		if !fn(ents[i].k, ents[i].v) {
			return
		}
	}
}

func (m *Map) Keys() []Value {
	out := make([]Value, 0, m.live)
	m.Each(func(k, _ Value) bool { out = append(out, k); return true })
	return out
}

func (m *Map) Values() []Value {
	out := make([]Value, 0, m.live)
	m.Each(func(_, v Value) bool { out = append(out, v); return true })
	return out
}

func valueSetKeys(vals []Value) []Value {
	m := NewMap()
	for _, v := range vals {
		m.Set(v, true)
	}
	return m.Keys()
}

func mapFromPairs(args []Value) *Map {
	pairs := arg(args, 0)
	if isUndef(pairs) {
		pairs = newArr(nil)
	}
	arr, ok := pairs.(*Array)
	if !ok {
		throwf("Map() requires an array of [key, value] pairs")
	}
	if len(args) > 2 {
		throwf("Map() accepts at most one default value")
	}
	m := NewMap()
	if len(args) == 2 {
		m.HasDef, m.Def = true, args[1]
	}
	for _, p := range arr.A {
		pa, ok := p.(*Array)
		if !ok || len(pa.A) != 2 {
			throwf("Map() requires each entry to be a [key, value] pair")
		}
		m.Set(pa.A[0], pa.A[1])
	}
	return m
}

// ---- bound-method helper ----

func method(name string, fn func(in *Interp, args []Value) Value) *Builtin {
	return &Builtin{Name: name, Fn: fn}
}

func requireVal(v Value) {
	if isUndef(v) {
		throwf("Collections cannot store undefined; use null instead")
	}
}

// ---- Set ----

type Set struct{ m *Map }

func newSet(vals []Value) *Set {
	s := &Set{NewMap()}
	for _, v := range vals {
		s.m.Set(v, true)
	}
	return s
}

func (s *Set) Values() []Value { return s.m.Keys() }

func (s *Set) member(name string) Value {
	switch name {
	case "add":
		return method(name, func(in *Interp, a []Value) Value {
			if s.m.Has(arg(a, 0)) {
				return false
			}
			s.m.Set(arg(a, 0), true)
			return true
		})
	case "remove":
		return method(name, func(in *Interp, a []Value) Value { return s.m.Delete(arg(a, 0)) })
	case "has":
		return method(name, func(in *Interp, a []Value) Value { return s.m.Has(arg(a, 0)) })
	case "size":
		return method(name, func(in *Interp, a []Value) Value { return float64(s.m.Len()) })
	case "isEmpty":
		return method(name, func(in *Interp, a []Value) Value { return s.m.Len() == 0 })
	case "clear":
		return method(name, func(in *Interp, a []Value) Value { s.m.Clear(); return nil })
	case "values":
		return method(name, func(in *Interp, a []Value) Value { return newArr(s.Values()) })
	case "union", "intersect", "diff":
		return method(name, func(in *Interp, a []Value) Value {
			o, ok := arg(a, 0).(*Set)
			if !ok {
				throwf("Set operations require another Set")
			}
			var out []Value
			switch name {
			case "union":
				out = append(s.Values(), o.Values()...)
			case "intersect":
				for _, v := range s.Values() {
					if o.m.Has(v) {
						out = append(out, v)
					}
				}
			default:
				for _, v := range s.Values() {
					if !o.m.Has(v) {
						out = append(out, v)
					}
				}
			}
			return newSet(out)
		})
	}
	return nil
}

// ---- Counter ----

type Counter struct{ m *Map }

func (c *Counter) get(k Value) float64 {
	if v, ok := c.m.Lookup(k); ok {
		return v.(float64)
	}
	return 0
}

func (c *Counter) ranked(limit Value, asc bool) *Array {
	if !isUndef(limit) {
		f, ok := limit.(float64)
		if !ok || !isSafeInt(f) || f < 0 {
			throwf("Counter result limit must be a non-negative integer")
		}
	}
	type kv struct {
		k Value
		n float64
	}
	var es []kv
	c.m.Each(func(k, v Value) bool { es = append(es, kv{k, v.(float64)}); return true })
	sort.SliceStable(es, func(i, j int) bool {
		if asc {
			return es[i].n < es[j].n
		}
		return es[i].n > es[j].n
	})
	if f, ok := limit.(float64); ok && int(f) < len(es) {
		es = es[:int(f)]
	}
	out := make([]Value, len(es))
	for i, e := range es {
		out[i] = newArr([]Value{e.k, e.n})
	}
	return newArr(out)
}

func (c *Counter) member(name string) Value {
	switch name {
	case "add":
		return method(name, func(in *Interp, a []Value) Value {
			amt := 1.0
			if x := arg(a, 1); !isUndef(x) {
				f, ok := x.(float64)
				if !ok || !isSafeInt(f) || f <= 0 {
					throwf("Counter.add() amount must be a positive integer")
				}
				amt = f
			}
			n := c.get(arg(a, 0)) + amt
			if n > 9007199254740991 {
				throwf("Counter count exceeds the safe integer range")
			}
			c.m.Set(arg(a, 0), n)
			return n
		})
	case "get":
		return method(name, func(in *Interp, a []Value) Value { return c.get(arg(a, 0)) })
	case "mostCommon":
		return method(name, func(in *Interp, a []Value) Value { return c.ranked(arg(a, 0), false) })
	case "leastCommon":
		return method(name, func(in *Interp, a []Value) Value { return c.ranked(arg(a, 0), true) })
	case "entries":
		return method(name, func(in *Interp, a []Value) Value { return c.ranked(Undef, false) })
	case "size":
		return method(name, func(in *Interp, a []Value) Value { return float64(c.m.Len()) })
	case "isEmpty":
		return method(name, func(in *Interp, a []Value) Value { return c.m.Len() == 0 })
	case "clear":
		return method(name, func(in *Interp, a []Value) Value { c.m.Clear(); return nil })
	}
	return nil
}

// ---- Stack ----

type Stack struct{ a []Value }

func (s *Stack) snapshot() []Value {
	out := make([]Value, len(s.a))
	for i, v := range s.a {
		out[len(s.a)-1-i] = v
	}
	return out
}

func (s *Stack) member(name string) Value {
	switch name {
	case "push":
		return method(name, func(in *Interp, a []Value) Value { requireVal(arg(a, 0)); s.a = append(s.a, arg(a, 0)); return nil })
	case "pop":
		return method(name, func(in *Interp, a []Value) Value {
			if len(s.a) == 0 {
				return nil
			}
			v := s.a[len(s.a)-1]
			s.a = s.a[:len(s.a)-1]
			return v
		})
	case "peek":
		return method(name, func(in *Interp, a []Value) Value {
			if len(s.a) == 0 {
				return nil
			}
			return s.a[len(s.a)-1]
		})
	case "size":
		return method(name, func(in *Interp, a []Value) Value { return float64(len(s.a)) })
	case "isEmpty":
		return method(name, func(in *Interp, a []Value) Value { return len(s.a) == 0 })
	case "clear":
		return method(name, func(in *Interp, a []Value) Value { s.a = nil; return nil })
	}
	return nil
}

// ---- Queue ----

type Queue struct {
	a    []Value
	head int
}

func (q *Queue) size() int { return len(q.a) - q.head }

func (q *Queue) snapshot() []Value { return append([]Value(nil), q.a[q.head:]...) }

func (q *Queue) member(name string) Value {
	switch name {
	case "push":
		return method(name, func(in *Interp, a []Value) Value { requireVal(arg(a, 0)); q.a = append(q.a, arg(a, 0)); return nil })
	case "pop":
		return method(name, func(in *Interp, a []Value) Value {
			if q.size() == 0 {
				return nil
			}
			v := q.a[q.head]
			q.a[q.head] = nil
			q.head++
			if q.head >= 64 && q.head*2 >= len(q.a) {
				q.a = append([]Value(nil), q.a[q.head:]...)
				q.head = 0
			}
			return v
		})
	case "peek":
		return method(name, func(in *Interp, a []Value) Value {
			if q.size() == 0 {
				return nil
			}
			return q.a[q.head]
		})
	case "size":
		return method(name, func(in *Interp, a []Value) Value { return float64(q.size()) })
	case "isEmpty":
		return method(name, func(in *Interp, a []Value) Value { return q.size() == 0 })
	case "clear":
		return method(name, func(in *Interp, a []Value) Value { q.a, q.head = nil, 0; return nil })
	}
	return nil
}

// ---- Deque (ring buffer) ----

type Deque struct {
	a          []Value
	head, size int
}

func (d *Deque) grow() {
	if d.size < len(d.a) {
		return
	}
	n := len(d.a) * 2
	if n == 0 {
		n = 8
	}
	na := make([]Value, n)
	for i := 0; i < d.size; i++ {
		na[i] = d.a[(d.head+i)%len(d.a)]
	}
	d.a, d.head = na, 0
}

func (d *Deque) snapshot() []Value {
	out := make([]Value, d.size)
	for i := range out {
		out[i] = d.a[(d.head+i)%len(d.a)]
	}
	return out
}

func (d *Deque) member(name string) Value {
	switch name {
	case "pushFront":
		return method(name, func(in *Interp, a []Value) Value {
			requireVal(arg(a, 0))
			d.grow()
			d.head = (d.head - 1 + len(d.a)) % len(d.a)
			d.a[d.head] = arg(a, 0)
			d.size++
			return nil
		})
	case "pushBack":
		return method(name, func(in *Interp, a []Value) Value {
			requireVal(arg(a, 0))
			d.grow()
			d.a[(d.head+d.size)%len(d.a)] = arg(a, 0)
			d.size++
			return nil
		})
	case "popFront":
		return method(name, func(in *Interp, a []Value) Value {
			if d.size == 0 {
				return nil
			}
			v := d.a[d.head]
			d.a[d.head] = nil
			d.head = (d.head + 1) % len(d.a)
			d.size--
			return v
		})
	case "popBack":
		return method(name, func(in *Interp, a []Value) Value {
			if d.size == 0 {
				return nil
			}
			i := (d.head + d.size - 1) % len(d.a)
			v := d.a[i]
			d.a[i] = nil
			d.size--
			return v
		})
	case "peekFront":
		return method(name, func(in *Interp, a []Value) Value {
			if d.size == 0 {
				return nil
			}
			return d.a[d.head]
		})
	case "peekBack":
		return method(name, func(in *Interp, a []Value) Value {
			if d.size == 0 {
				return nil
			}
			return d.a[(d.head+d.size-1)%len(d.a)]
		})
	case "size":
		return method(name, func(in *Interp, a []Value) Value { return float64(d.size) })
	case "isEmpty":
		return method(name, func(in *Interp, a []Value) Value { return d.size == 0 })
	case "clear":
		return method(name, func(in *Interp, a []Value) Value { d.a, d.head, d.size = nil, 0, 0; return nil })
	}
	return nil
}

// ---- PriorityQueue (min-heap, stable) ----

type pqItem struct {
	v     Value
	prio  Value
	order int
}

type PQ struct {
	h   []pqItem
	seq int
}

func (q *PQ) before(a, b pqItem) bool {
	return lessValues(a.prio, b.prio) || (equalValues(a.prio, b.prio) && a.order < b.order)
}

func (q *PQ) snapshot() []Value {
	hs := append([]pqItem(nil), q.h...)
	sort.Slice(hs, func(i, j int) bool { return q.before(hs[i], hs[j]) })
	out := make([]Value, len(hs))
	for i, it := range hs {
		out[i] = it.v
	}
	return out
}

func (q *PQ) member(name string) Value {
	switch name {
	case "push":
		return method(name, func(in *Interp, a []Value) Value {
			requireVal(arg(a, 0))
			p := arg(a, 1)
			if f, ok := p.(float64); !(ok && !math.IsNaN(f) && !math.IsInf(f, 0)) {
				if _, isBig := p.(*big.Int); !isBig {
					throwf("PriorityQueue.push() priority must be a finite number")
				}
			}
			it := pqItem{arg(a, 0), p, q.seq}
			q.seq++
			i := len(q.h)
			q.h = append(q.h, it)
			for i > 0 {
				par := (i - 1) / 2
				if !q.before(it, q.h[par]) {
					break
				}
				q.h[i] = q.h[par]
				i = par
			}
			q.h[i] = it
			return nil
		})
	case "pop":
		return method(name, func(in *Interp, a []Value) Value {
			if len(q.h) == 0 {
				return nil
			}
			first := q.h[0]
			last := q.h[len(q.h)-1]
			q.h = q.h[:len(q.h)-1]
			if len(q.h) > 0 {
				i := 0
				for {
					l := i*2 + 1
					if l >= len(q.h) {
						break
					}
					c := l
					if r := l + 1; r < len(q.h) && q.before(q.h[r], q.h[l]) {
						c = r
					}
					if !q.before(q.h[c], last) {
						break
					}
					q.h[i] = q.h[c]
					i = c
				}
				q.h[i] = last
			}
			return first.v
		})
	case "peek":
		return method(name, func(in *Interp, a []Value) Value {
			if len(q.h) == 0 {
				return nil
			}
			return q.h[0].v
		})
	case "size":
		return method(name, func(in *Interp, a []Value) Value { return float64(len(q.h)) })
	case "isEmpty":
		return method(name, func(in *Interp, a []Value) Value { return len(q.h) == 0 })
	case "clear":
		return method(name, func(in *Interp, a []Value) Value { q.h, q.seq = nil, 0; return nil })
	}
	return nil
}

// ---- Point ----

func newPoint(args []Value) *Point {
	x, ok1 := arg(args, 0).(float64)
	y, ok2 := arg(args, 1).(float64)
	if !ok1 || !ok2 || math.IsNaN(x) || math.IsInf(x, 0) || math.IsNaN(y) || math.IsInf(y, 0) {
		throwf("Point() requires two finite numbers")
	}
	p := &Point{X: x, Y: y}
	if z := arg(args, 2); !isUndef(z) {
		zf, ok := z.(float64)
		if !ok || math.IsNaN(zf) || math.IsInf(zf, 0) {
			throwf("Point() z must be a finite number")
		}
		p.Z, p.HasZ = zf, true
	}
	return p
}

func (p *Point) offset(dx, dy float64) *Point {
	return &Point{X: p.X + dx, Y: p.Y + dy, Z: p.Z, HasZ: p.HasZ}
}

func (p *Point) member(name string) Value {
	switch name {
	case "x":
		return p.X
	case "y":
		return p.Y
	case "z":
		return p.Z
	case "manhattan":
		return method(name, func(in *Interp, a []Value) Value {
			o, ok := arg(a, 0).(*Point)
			if !ok {
				throwf("Point.manhattan() requires a Point")
			}
			return math.Abs(p.X-o.X) + math.Abs(p.Y-o.Y) + math.Abs(p.Z-o.Z)
		})
	case "distance":
		return method(name, func(in *Interp, a []Value) Value {
			o, ok := arg(a, 0).(*Point)
			if !ok {
				throwf("Point.distance() requires a Point")
			}
			return math.Hypot(math.Hypot(p.X-o.X, p.Y-o.Y), p.Z-o.Z)
		})
	case "inRect":
		return method(name, func(in *Interp, a []Value) Value {
			x, ok1 := arg(a, 0).(*Point)
			y, ok2 := arg(a, 1).(*Point)
			if !ok1 || !ok2 {
				throwf("Point.inRect() requires two Points")
			}
			if p.HasZ != x.HasZ || p.HasZ != y.HasZ {
				throwf("Point.inRect() requires Points with matching dimensions")
			}
			return p.X >= math.Min(x.X, y.X) && p.X <= math.Max(x.X, y.X) &&
				p.Y >= math.Min(x.Y, y.Y) && p.Y <= math.Max(x.Y, y.Y) &&
				p.Z >= math.Min(x.Z, y.Z) && p.Z <= math.Max(x.Z, y.Z)
		})
	case "neighbors4":
		return method(name, func(in *Interp, a []Value) Value {
			d := [][2]float64{{0, -1}, {-1, 0}, {1, 0}, {0, 1}}
			out := make([]Value, len(d))
			for i, o := range d {
				out[i] = p.offset(o[0], o[1])
			}
			return newArr(out)
		})
	case "neighbors8":
		return method(name, func(in *Interp, a []Value) Value {
			d := [][2]float64{{-1, -1}, {0, -1}, {1, -1}, {-1, 0}, {1, 0}, {-1, 1}, {0, 1}, {1, 1}}
			out := make([]Value, len(d))
			for i, o := range d {
				out[i] = p.offset(o[0], o[1])
			}
			return newArr(out)
		})
	}
	return nil
}

// collectionMember dispatches `.name` on a collection-like object.
func collectionMember(v Value, name string) (Value, bool) {
	switch x := v.(type) {
	case *Set:
		return x.member(name), true
	case *Counter:
		return x.member(name), true
	case *Stack:
		return x.member(name), true
	case *Queue:
		return x.member(name), true
	case *Deque:
		return x.member(name), true
	case *PQ:
		return x.member(name), true
	}
	return nil, false
}
