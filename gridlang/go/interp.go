package main

import (
	"bufio"
	"math"
	"math/big"
	"os"
	"strings"
	"sync/atomic"
	"time"
)

type unsetT struct{}

// unset marks a global/local slot that has not been assigned yet.
var unset Value = unsetT{}

// Scope holds the local slots of one function call; parent is the defining (closure) scope.
type Scope struct {
	vals   []Value
	proto  *Proto
	parent *Scope
}

const maxDepth = 20000

type Interp struct {
	// globals: name ids are interned program-wide; gtab is indexed by id.
	nameIDs map[string]int
	names   []string
	gtab    []Value

	frames   []frame
	stack    []Value
	assertFn *Builtin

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
		out:     bufio.NewWriterSize(os.Stdout, 64*1024),
		surf:    surf,
		inputs:  map[string]string{},
		stack:   make([]Value, 0, 1024),
	}
	in.setupBuiltins()
	if f, ok := in.globalLookup("assert"); ok {
		in.assertFn, _ = f.(*Builtin)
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
		in.gtab = append(in.gtab, unset)
	}
}

func (in *Interp) setGlobal(name string, v Value) {
	id := in.nameID(name)
	in.growGlobals()
	in.gtab[id] = v
}

func (in *Interp) globalLookup(name string) (Value, bool) {
	id, ok := in.nameIDs[name]
	if !ok || id >= len(in.gtab) || in.gtab[id] == unset {
		return nil, false
	}
	return in.gtab[id], true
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
		in.pushFrame(f, args, len(in.stack))
		return in.run(len(in.frames) - 1)
	}
	throwf("value is not a function")
	return nil
}

// pushFrame starts a call of f with args; the frame's stack base is base.
func (in *Interp) pushFrame(f *Func, args []Value, base int) {
	in.depth++
	if in.depth > maxDepth {
		in.depth = 0
		throwf("Maximum call stack size exceeded")
	}
	p := f.Proto
	vals := make([]Value, p.nslots)
	n := p.nparams
	for i := 0; i < n; i++ {
		if i < len(args) && !isUndef(args[i]) {
			vals[i] = args[i]
		} else {
			vals[i] = nil
		}
	}
	for i := n; i < len(vals); i++ {
		vals[i] = unset
	}
	in.frames = append(in.frames, frame{proto: p, scope: &Scope{vals: vals, proto: p, parent: f.Scope}, base: base})
}

// ---- semantics shared by the VM ----

func (in *Interp) indexSet(obj, idx, val Value, p P) {
	switch o := obj.(type) {
	case *Point:
		throwAt(p.Line, p.Col, "AttributeError", "Point coordinates are immutable")
	case *Set, *Counter, *Stack, *Queue, *Deque, *PQ:
		throwAt(p.Line, p.Col, "AttributeError", "Cannot assign collection members")
	case *Array:
		if f, ok := idx.(float64); ok && f == math.Trunc(f) && f >= 0 && f < 1e9 {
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
	f, ok := in.globalLookup(name)
	if !ok || !isCallable(f) {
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
		if s, ok := idx.(string); ok {
			if v := o.prop(s); !isUndef(v) {
				return v
			}
		}
		return nil
	}
	if m, ok := collectionMember(obj, jsString(idx)); ok {
		return m
	}
	return nil
}

func (in *Interp) memberGet(obj Value, prop string) Value {
	switch o := obj.(type) {
	case *Point:
		return o.member(prop)
	case *Map:
		return nullIfUndef(o.Get(in, prop))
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
	}
	if m, ok := collectionMember(obj, prop); ok {
		return m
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
