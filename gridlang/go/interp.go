package main

import (
	"bufio"
	"math"
	"math/big"
	"os"
	"runtime/debug"
	"strings"
	"sync"
	"sync/atomic"
	"time"
)

type unsetT struct{}

// unset marks a global/local slot that has not been assigned yet.
var unset Value = unsetT{}

// slot is a VM stack/local/global cell. Numbers are stored unboxed: v == numTag and f holds the
// value, so arithmetic on locals and globals never allocates. Any other value lives in v.
// Invariant: v is never a raw float64.
type slot struct {
	v Value
	f float64
}

type numT struct{ _ byte }

var numTag Value = &numT{}

func fromValue(v Value) slot {
	if f, ok := v.(float64); ok {
		return slot{numTag, f}
	}
	return slot{v: v}
}

// value boxes a number (allocating for non-small values); other values are returned as is.
func (s slot) value() Value {
	if s.v == numTag {
		return boxNum(s.f)
	}
	return s.v
}

// smallInts caches boxed integer-valued floats so storing common numbers (indices, counters,
// coordinates) into arrays/maps or passing them to builtins does not allocate. Filled lazily.
const smallIntMax = 1 << 16

var smallInts [smallIntMax]Value

func boxNum(f float64) Value {
	if i := int(f); uint(i) < smallIntMax && math.Float64bits(float64(i)) == math.Float64bits(f) {
		if v := smallInts[i]; v != nil {
			return v
		}
		var v Value = f
		smallInts[i] = v
		return v
	}
	return f
}

func truthyS(s slot) bool {
	if s.v == numTag {
		return s.f != 0
	}
	return truthy(s.v)
}

// Scope holds the local slots of one function call; parent is the defining (closure) scope.
type Scope struct {
	vals   []slot
	proto  *Proto
	parent *Scope
	inline [6]slot // backing store for small frames (avoids a second allocation)
}

const maxDepth = 20000

var gcOnce sync.Once

type Interp struct {
	methods map[string]*Builtin // receiver-first builtins, reachable only as x.name(...)
	// globals: name ids are interned program-wide; gtab is indexed by id.
	nameIDs map[string]int
	names   []string
	gtab    []slot

	// protected: builtin object names (math, search) that scripts may not assign to.
	protected map[string]bool

	frames    []frame
	stack     []slot
	assertFn  *Builtin
	rangeFn   *Builtin
	scopePool []*Scope // recycled scopes of functions that create no closures

	out    *bufio.Writer
	lastFl time.Time

	surf *Surface

	inputData   string
	inputLoaded bool
	inputFile   string
	inputs      map[string]string
	stdinR      *bufio.Reader
	inputLines  []string
	inputIdx    int

	debug bool

	lastLine, lastCol int
	depth             int

	anim *animation
	rec  *recorder
	stop atomic.Bool
}

func NewInterp(surf *Surface) *Interp {
	in := &Interp{
		nameIDs: map[string]int{},
		methods: map[string]*Builtin{},
		out:     bufio.NewWriterSize(os.Stdout, 64*1024),
		surf:    surf,
		inputs:  map[string]string{},
		stack:   make([]slot, 0, 1024),
	}
	gcOnce.Do(func() { debug.SetGCPercent(400) }) // short-lived CLI: trade memory for fewer collections
	in.setupBuiltins()
	if f, ok := in.globalLookup("assert"); ok {
		in.assertFn, _ = f.(*Builtin)
	}
	if f, ok := in.globalLookup("range"); ok {
		in.rangeFn, _ = f.(*Builtin)
	}
	return in
}

// nameID interns a variable name.
func (in *Interp) nameID(name string) int {
	if id, ok := in.nameIDs[name]; ok {
		return id
	}
	id := len(in.names)
	in.nameIDs[name] = id
	in.names = append(in.names, name)
	return id
}

func (in *Interp) growGlobals() {
	for len(in.gtab) < len(in.names) {
		in.gtab = append(in.gtab, slot{v: unset})
	}
}

func (in *Interp) setGlobal(name string, v Value) {
	id := in.nameID(name)
	in.growGlobals()
	in.gtab[id] = fromValue(v)
}

func (in *Interp) globalLookup(name string) (Value, bool) {
	id, ok := in.nameIDs[name]
	if !ok || id >= len(in.gtab) || in.gtab[id].v == unset {
		return nil, false
	}
	return in.gtab[id].value(), true
}

func (in *Interp) flush() { in.out.Flush(); in.lastFl = time.Now() }

func (in *Interp) printLine(s string) {
	in.out.WriteString(s)
	in.out.WriteByte('\n')
	if time.Since(in.lastFl) > 50*time.Millisecond {
		in.flush()
	}
}

func (in *Interp) logMsg(s string) { in.printLine(s) }

// Run compiles and executes a program; returns an error for uncaught script errors.
func (in *Interp) Run(prog *Program) (err error) {
	defer in.flush()
	defer func() {
		if r := recover(); r != nil {
			ge, ok := r.(*GridLangError)
			if !ok {
				panic(r)
			}
			if ge.Line == 0 && in.lastLine > 0 {
				ge = &GridLangError{Msg: ge.Msg, Line: in.lastLine, Col: in.lastCol, Type: ge.Type}
			}
			err = ge
		}
	}()
	main := in.compileProgram(prog)
	in.frames = append(in.frames[:0], frame{proto: main})
	in.run(0)
	in.flush()
	return in.runAnimation()
}

// call invokes a function value from Go (builtins, animation callbacks).
func (in *Interp) call(fn Value, args []Value) Value {
	switch f := fn.(type) {
	case *Builtin:
		return f.Fn(in, args)
	case *Func:
		sl := make([]slot, len(args))
		for i, a := range args {
			sl[i] = fromValue(a)
		}
		in.pushFrame(f, sl, len(in.stack))
		return in.run(len(in.frames) - 1)
	}
	throwf("value is not a function")
	return nil
}

// pushFrame starts a call of f with args; the frame's stack base is base.
func (in *Interp) pushFrame(f *Func, args []slot, base int) {
	in.depth++
	if in.depth > maxDepth {
		in.depth = 0
		name := f.Proto.name
		if name == "" {
			name = "<anonymous>"
		}
		throwf("Maximum call stack size exceeded (depth %d, in %s)", maxDepth, name)
	}
	p := f.Proto
	var sc *Scope
	if k := len(in.scopePool); k > 0 {
		sc = in.scopePool[k-1]
		in.scopePool = in.scopePool[:k-1]
	} else {
		sc = new(Scope)
	}
	var vals []slot
	if p.nslots <= len(sc.inline) {
		vals = sc.inline[:p.nslots]
	} else {
		vals = make([]slot, p.nslots)
	}
	n := p.nparams
	for i := 0; i < n; i++ {
		if i < len(args) && !isUndef(args[i].v) {
			vals[i] = args[i]
		} else {
			vals[i] = slot{}
		}
	}
	for i := n; i < len(vals); i++ {
		vals[i] = slot{v: unset}
	}
	sc.vals, sc.proto, sc.parent = vals, p, f.Scope
	in.frames = append(in.frames, frame{proto: p, scope: sc, base: base})
}

// ---- semantics shared by the VM ----

func (in *Interp) indexSet(obj, idx, val Value, p P) {
	switch o := obj.(type) {
	case *Point:
		throwAt(p.Line, p.Col, "AttributeError", "Point coordinates are immutable")
	case *Set, *Counter, *Stack, *Queue, *Deque, *PQ:
		throwAt(p.Line, p.Col, "AttributeError", "Cannot assign collection members")
	case *Array:
		if f, ok := idx.(float64); ok && f < 0 && f == math.Trunc(f) && f >= -float64(len(o.A)) {
			o.A[len(o.A)+int(f)] = val
		} else if ok && f == math.Trunc(f) && f >= 0 && f < 1e9 {
			i := int(f)
			for len(o.A) <= i {
				o.A = append(o.A, Undef)
			}
			o.A[i] = val
		} else if s, ok := idx.(string); ok {
			if i, ok := arrayIndexStr(s); ok {
				for len(o.A) <= i {
					o.A = append(o.A, Undef)
				}
				o.A[i] = val
			}
		}
	case *Map:
		o.Set(idx, val)
	case *Grid:
		pt, ok := idx.(*Point)
		if !ok {
			throwAt(p.Line, p.Col, "TypeError", "Grid index must be a Point")
		}
		if !o.inBounds(pt.X, pt.Y) {
			throwAt(p.Line, p.Col, "IndexError", "Grid index out of bounds: (%s, %s)", numStr(pt.X), numStr(pt.Y))
		}
		if pt.X == float64(int(pt.X)) && pt.Y == float64(int(pt.Y)) {
			o.row(int(pt.Y)).A[int(pt.X)] = val
		}
	default:
		if t := primitiveKind(obj); t != "" {
			throwAt(p.Line, p.Col, "RuntimeError", "Cannot index assign %s", t)
		}
	}
}

func (in *Interp) memberSet(obj Value, prop string, val Value, p P) {
	switch o := obj.(type) {
	case *Point:
		throwAt(p.Line, p.Col, "AttributeError", "Point coordinates are immutable")
	case *Set, *Counter, *Stack, *Queue, *Deque, *PQ:
		throwAt(p.Line, p.Col, "AttributeError", "Cannot assign collection members")
	case *Map:
		o.Set(prop, val)
	case *Grid:
		switch prop {
		case "diags":
			o.Diags = truthy(val)
		case "cellSize":
			o.CellSize = toInt(val)
		case "colorMap":
			if _, ok := val.(*Map); !ok {
				throwAt(p.Line, p.Col, "TypeError", "Grid.colorMap must be an object")
			}
			o.ColorMap = val.(*Map)
		default:
			throwAt(p.Line, p.Col, "AttributeError", "Cannot assign to Grid.%s", prop)
		}
	default:
		if t := primitiveKind(obj); t != "" {
			throwAt(p.Line, p.Col, "RuntimeError", "Cannot set member '%s' of %s", prop, t)
		}
	}
}

// binSlow is the general (non-float-fast-path) binary operator.
func binSlow(o op, l, r Value) Value {
	switch o {
	case opAdd:
		return arith("+", l, r)
	case opSub:
		return arith("-", l, r)
	case opMul:
		return arith("*", l, r)
	case opDiv:
		return arith("/", l, r)
	case opMod:
		return arith("%", l, r)
	case opFloorDiv:
		return arith("//", l, r)
	case opBAnd:
		return bitop("&", l, r)
	case opBOr:
		return bitop("|", l, r)
	case opBXor:
		return bitop("^", l, r)
	case opShl:
		return bitop("<<", l, r)
	case opShr:
		return bitop(">>", l, r)
	case opPow:
		return arith("**", l, r)
	case opEq:
		return equalValues(l, r)
	case opNe:
		return !equalValues(l, r)
	case opLt:
		lt, _, _ := cmpValues(l, r)
		return lt
	case opGt:
		_, gt, _ := cmpValues(l, r)
		return gt
	case opLe:
		_, gt, ok := cmpValues(l, r)
		return ok && !gt
	case opGe:
		lt, _, ok := cmpValues(l, r)
		return ok && !lt
	case opIn:
		switch x := r.(type) {
		case *Map:
			return x.Has(l)
		case *Set:
			return x.m.Has(l)
		case *Array:
			return containsValue(x.A, l)
		case string:
			return strings.Contains(x, jsString(l))
		}
		return false
	}
	return nil
}

func negate(x Value) Value {
	switch v := x.(type) {
	case float64:
		return -v
	case *big.Int:
		return new(big.Int).Neg(v)
	}
	return -toNum(x)
}

// ufcs mirrors the JS VM: on arrays and strings, any global function is also a method
// (x.f(args) calls f(x, args)). Returns nil if no such global function exists.
func (in *Interp) ufcs(obj Value, name string) Value {
	var f Value
	if b, ok := in.methods[name]; ok {
		f = b
	} else if g, ok := in.globalLookup(name); ok && isCallable(g) {
		f = g
	} else {
		return nil
	}
	return method(name, func(in *Interp, a []Value) Value {
		return in.call(f, append([]Value{obj}, a...))
	})
}

// propOfObject emulates plain JS property reads (obj[prop]) on non-Map objects.
func (in *Interp) propOfObject(o Value, prop string) Value {
	switch x := o.(type) {
	case *Array:
		if prop == "length" {
			return float64(len(x.A))
		}
		if i, ok := arrayIndexStr(prop); ok && i < len(x.A) {
			return x.A[i]
		}
	case *Point:
		switch prop {
		case "x":
			return x.X
		case "y":
			return x.Y
		case "z":
			return x.Z
		}
	case *Grid:
		return x.prop(prop)
	case *Regex:
		if prop == "pattern" {
			return x.Pattern
		}
	}
	return Undef
}

func arrayIndexStr(s string) (int, bool) {
	if s == "" || len(s) > 9 || (len(s) > 1 && s[0] == '0') {
		return 0, false
	}
	n := 0
	for i := 0; i < len(s); i++ {
		if s[i] < '0' || s[i] > '9' {
			return 0, false
		}
		n = n*10 + int(s[i]-'0')
	}
	return n, true
}

func (in *Interp) indexGet(obj, idx Value) Value {
	switch o := obj.(type) {
	case *Array:
		if f, ok := idx.(float64); ok {
			if f < 0 && f == math.Trunc(f) {
				f += float64(len(o.A))
			}
			if f >= 0 && f == math.Trunc(f) && int(f) < len(o.A) {
				return o.A[int(f)]
			}
			return Undef
		}
		if s, ok := idx.(string); ok {
			if s == "length" {
				return float64(len(o.A))
			}
			if i, ok := arrayIndexStr(s); ok && i < len(o.A) {
				return o.A[i]
			}
		}
		return Undef
	case *Map:
		return nullIfUndef(o.Get(in, idx))
	case string:
		if f, ok := idx.(float64); ok {
			if f < 0 && f == math.Trunc(f) {
				f += float64(strLen(o))
			}
			return strCharAt(o, f)
		}
		if s, ok := idx.(string); ok && s == "length" {
			return float64(strLen(o))
		}
		return Undef
	case *Point:
		if s, ok := idx.(string); ok {
			if m := o.member(s); m != nil {
				return m
			}
		}
		return nil
	case *Grid:
		if _, ok := idx.(float64); ok { // g[y] is row y (array-like, so older code that treated input_grid() as rows keeps working)
			return in.indexGet(&Array{A: o.Data}, idx)
		}
		if pt, ok := idx.(*Point); ok { // g[p] reads a cell like g.get(p); null when out of bounds
			if !o.inBounds(pt.X, pt.Y) {
				return nil
			}
			return o.cell(pt.X, pt.Y)
		}
		if s, ok := idx.(string); ok {
			if v := o.prop(s); !isUndef(v) {
				return v
			}
		}
		return nil
	case *Counter: // c[k] is the count (0 when absent), like c.get(k)
		return o.get(idx)
	}
	if m, ok := collectionMember(obj, jsString(idx)); ok {
		return m
	}
	if t := primitiveKind(obj); t != "" {
		throwf("Cannot index %s", t)
	}
	return nil
}

// primitiveKind returns the JS typeof of values that have no members or
// indexes (null, booleans, numbers, BigInts), or "" for everything else.
func primitiveKind(v Value) string {
	switch v.(type) {
	case nil:
		return "object"
	case bool:
		return "boolean"
	case float64:
		return "number"
	case *big.Int:
		return "bigint"
	}
	return ""
}

func (in *Interp) memberGet(obj Value, prop string) Value {
	if prop == "len" && (obj == nil || isUndef(obj)) { // null.len() is 0
		return method("len", func(in *Interp, a []Value) Value { return 0.0 })
	}
	switch o := obj.(type) {
	case *Point:
		return o.member(prop)
	case *Map:
		if prop == "remove" && !o.Has(prop) { // m.remove(k); a real key named "remove" wins
			return method("remove", func(in *Interp, a []Value) Value {
				if len(a) != 1 {
					throwf("remove(key) requires exactly one key")
				}
				return o.Delete(a[0])
			})
		}
		if _, ok := in.methods[prop]; ok && !o.Has(prop) { // m.keys(), m.len(), ...; a real key wins
			return in.ufcs(obj, prop)
		}
		return nullIfUndef(o.Get(in, prop))
	case float64, *big.Int:
		if v := in.ufcs(obj, prop); v != nil {
			return v
		}
		throwf("Cannot access member '%s' of %s", prop, primitiveKind(obj))
	case *Regex:
		return o.member(prop)
	case string:
		if prop != "length" {
			if v := in.ufcs(obj, prop); v != nil {
				return v
			}
		}
		if v := stringMember(o, prop); v != nil {
			return v
		}
		return nil
	case *Array:
		if prop != "remove" { // arr.remove(v) removes by value; the global remove() removes by index
			if v := in.ufcs(obj, prop); v != nil {
				return v
			}
		}
		if v := arrayMember(o, prop); v != nil {
			return v
		}
		return nil
	case *Grid:
		if v := o.member(prop); v != nil {
			return v
		}
		return nil
	case *Iter:
		if v := o.member(in, prop); v != nil {
			return v
		}
		throwf("Cannot access member '%s' of iterator", prop)
	}
	if m, ok := collectionMember(obj, prop); ok {
		if m == nil {
			if v := in.ufcs(obj, prop); v != nil {
				return v
			}
		}
		return m
	}
	if t := primitiveKind(obj); t != "" {
		throwf("Cannot access member '%s' of %s", prop, t)
	}
	return nil
}

// nullIfUndef: map reads of missing (or undefined-valued) keys yield null.
func nullIfUndef(v Value) Value {
	if isUndef(v) {
		return nil
	}
	return v
}
