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

type Env struct {
	vars   map[string]Value
	parent *Env
}

func NewEnv(parent *Env) *Env { return &Env{vars: make(map[string]Value, 4), parent: parent} }

func (e *Env) lookup(name string) (Value, bool) {
	for c := e; c != nil; c = c.parent {
		if v, ok := c.vars[name]; ok {
			return v, true
		}
	}
	return nil, false
}

func (e *Env) set(name string, v Value) { e.vars[name] = v }

// assign updates an existing binding up the chain, else defines in the current scope.
func (e *Env) assign(name string, v Value) {
	for c := e; c != nil; c = c.parent {
		if _, ok := c.vars[name]; ok {
			c.vars[name] = v
			return
		}
	}
	e.vars[name] = v
}

type ctrl int

const (
	cNone ctrl = iota
	cBreak
	cContinue
	cReturn
)

const maxDepth = 20000

type Interp struct {
	global *Env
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
	ret               Value

	anim *animation
	rec  *recorder
	stop atomic.Bool
}

func NewInterp(surf *Surface) *Interp {
	in := &Interp{
		global: NewEnv(nil),
		out:    bufio.NewWriterSize(os.Stdout, 64*1024),
		surf:   surf,
		inputs: map[string]string{},
	}
	in.setupBuiltins()
	return in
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

// Run executes a program; returns an error for uncaught script errors.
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
	for _, s := range prog.Body {
		if in.exec(s, in.global) == cReturn {
			break
		}
	}
	in.flush()
	return in.runAnimation()
}

func (in *Interp) call(fn Value, args []Value) Value {
	switch f := fn.(type) {
	case *Builtin:
		return f.Fn(in, args)
	case *Func:
		in.depth++
		if in.depth > maxDepth {
			in.depth = 0
			throwf("Maximum call stack size exceeded")
		}
		env := NewEnv(f.Env)
		for i, p := range f.Params {
			if i < len(args) && !isUndef(args[i]) {
				env.vars[p] = args[i]
			} else {
				env.vars[p] = nil
			}
		}
		c := in.exec(f.Body, env)
		in.depth--
		if c == cReturn {
			r := in.ret
			in.ret = nil
			return r
		}
		return nil
	}
	throwf("value is not a function")
	return nil
}

func (in *Interp) exec(n Node, env *Env) ctrl {
	switch s := n.(type) {
	case *ExprStmt:
		in.eval(s.X, env)
	case *Block:
		for _, st := range s.Body {
			if c := in.exec(st, env); c != cNone {
				return c
			}
		}
	case *If:
		if truthy(in.eval(s.Cond, env)) {
			return in.exec(s.Then, env)
		} else if s.Else != nil {
			return in.exec(s.Else, env)
		}
	case *While:
		for truthy(in.eval(s.Cond, env)) {
			c := in.exec(s.Body, env)
			if c == cBreak {
				break
			}
			if c == cReturn {
				return c
			}
		}
	case *For:
		return in.execFor(s, env)
	case *FuncDef:
		env.set(s.Name, &Func{Name: s.Name, Params: s.Params, Body: s.Body, Env: env})
	case *Return:
		if s.Value != nil {
			in.ret = in.eval(s.Value, env)
		} else {
			in.ret = nil
		}
		return cReturn
	case *Break:
		return cBreak
	case *Continue:
		return cContinue
	default:
		in.eval(n, env)
	}
	return cNone
}

func (in *Interp) execFor(s *For, env *Env) ctrl {
	iter := in.eval(s.Iter, env)
	if st, ok := iter.(*Set); ok {
		iter = newArr(st.Values())
	} else if c, ok := iter.(*Counter); ok {
		iter = c.m
	} else if sn, ok := iter.(interface{ snapshot() []Value }); ok {
		iter = newArr(sn.snapshot())
	}
	loop := NewEnv(env)
	body := func() (stop bool, c ctrl) {
		c = in.exec(s.Body, loop)
		if c == cBreak {
			return true, cNone
		}
		if c == cReturn {
			return true, c
		}
		return false, cNone
	}
	switch it := iter.(type) {
	case *Array:
		for i := 0; i < len(it.A); i++ {
			if s.ValVar != "" {
				loop.vars[s.Var] = float64(i)
				loop.vars[s.ValVar] = it.A[i]
			} else {
				loop.vars[s.Var] = it.A[i]
			}
			if stop, c := body(); stop {
				return c
			}
		}
	case *Map:
		var res ctrl
		it.Each(func(k, v Value) bool {
			loop.vars[s.Var] = k
			if s.ValVar != "" {
				loop.vars[s.ValVar] = v
			}
			stop, c := body()
			res = c
			return !stop
		})
		return res
	default:
		throwAt(s.Line, s.Col, "RuntimeError", "For loop requires an iterable")
	}
	return cNone
}

func (in *Interp) eval(n Node, env *Env) Value {
	switch e := n.(type) {
	case *Lit:
		return e.V
	case *Ident:
		if v, ok := env.lookup(e.Name); ok {
			return v
		}
		if e.Name == "f" {
			throwAt(e.Line, e.Col, "RuntimeError", "Undefined variable: f. Did you mean to use an f-string? F-strings require no space between 'f' and the quote: f\"...\" not f \"...\"")
		}
		throwAt(e.Line, e.Col, "RuntimeError", "Undefined variable: %s", e.Name)
	case *BinOp:
		return in.evalBin(e, env)
	case *UnOp:
		x := in.eval(e.X, env)
		switch e.Op {
		case "-":
			switch v := x.(type) {
			case float64:
				return -v
			case *big.Int:
				return new(big.Int).Neg(v)
			}
			return -toNum(x)
		case "not":
			return !truthy(x)
		}
		throwAt(e.Line, e.Col, "RuntimeError", "Unknown unary operator: %s", e.Op)
	case *Call:
		return in.evalCall(e, env)
	case *Index:
		return in.indexGet(in.eval(e.Obj, env), in.eval(e.Idx, env))
	case *Member:
		return in.memberGet(in.eval(e.Obj, env), e.Prop)
	case *Assign:
		v := in.eval(e.Value, env)
		env.assign(e.Target, v)
		return v
	case *MultiAssign:
		v := in.eval(e.Value, env)
		arr, ok := v.(*Array)
		if !ok {
			throwAt(e.Line, e.Col, "TypeError", "Multiple assignment requires an array or iterable on the right side")
		}
		for i, t := range e.Targets {
			var val Value = nil
			if i < len(arr.A) {
				val = arr.A[i]
			}
			env.assign(t, val)
		}
		return v
	case *IndexAssign:
		obj := in.eval(e.Obj, env)
		idx := in.eval(e.Index, env)
		val := in.eval(e.Value, env)
		switch o := obj.(type) {
		case *Point:
			throwAt(e.Line, e.Col, "AttributeError", "Point coordinates are immutable")
		case *Set, *Counter, *Stack, *Queue, *Deque, *PQ:
			throwAt(e.Line, e.Col, "AttributeError", "Cannot assign collection members")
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
		return val
	case *MemberAssign:
		obj := in.eval(e.Obj, env)
		val := in.eval(e.Value, env)
		switch o := obj.(type) {
		case *Point:
			throwAt(e.Line, e.Col, "AttributeError", "Point coordinates are immutable")
		case *Set, *Counter, *Stack, *Queue, *Deque, *PQ:
			throwAt(e.Line, e.Col, "AttributeError", "Cannot assign collection members")
		case *Map:
			o.Set(e.Prop, val)
		case *Grid:
			switch e.Prop {
			case "diags":
				o.Diags = truthy(val)
			case "cellSize":
				o.CellSize = toInt(val)
			case "colorMap":
				if _, ok := val.(*Map); !ok {
					throwAt(e.Line, e.Col, "TypeError", "Grid.colorMap must be an object")
				}
				o.ColorMap = val.(*Map)
			default:
				throwAt(e.Line, e.Col, "AttributeError", "Cannot assign to Grid.%s", e.Prop)
			}
		}
		return val
	case *Ternary:
		if truthy(in.eval(e.Cond, env)) {
			return in.eval(e.Then, env)
		}
		return in.eval(e.Else, env)
	case *Elvis:
		l := in.eval(e.L, env)
		if truthy(l) {
			return l
		}
		return in.eval(e.R, env)
	case *FuncExpr:
		return &Func{Params: e.Params, Body: e.Body, Env: env}
	case *FStr:
		return in.evalFStr(e, env)
	case *RegexLit:
		return in.newRegex(e.Pattern)
	case *ArrayLit:
		out := make([]Value, len(e.Elems))
		for i, el := range e.Elems {
			out[i] = in.eval(el, env)
		}
		return newArr(out)
	case *MapLit:
		m := NewMap()
		for _, en := range e.Entries {
			m.Set(en.Key, in.eval(en.Val, env))
		}
		return m
	case *ExprStmt:
		return in.eval(e.X, env)
	}
	throwf("Unknown node type: %T", n)
	return nil
}

func (in *Interp) evalFStr(e *FStr, env *Env) Value {
	var sb strings.Builder
	for _, p := range e.Parts {
		if !p.IsVar {
			sb.WriteString(p.Str)
			continue
		}
		v, ok := env.lookup(p.Path[0])
		if !ok {
			throwf("Undefined variable: %s", p.Path[0])
		}
		for _, prop := range p.Path[1:] {
			switch o := v.(type) {
			case *Map:
				v = o.Get(in, prop)
			case nil, undefinedT, bool, float64, string, *big.Int:
				v = Undef
			default:
				v = in.propOfObject(o, prop)
			}
			if isUndef(v) {
				break
			}
		}
		sb.WriteString(toStr(v))
	}
	return sb.String()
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

func (in *Interp) evalCall(e *Call, env *Env) Value {
	fn := in.eval(e.Fn, env)
	args := make([]Value, len(e.Args))
	for i, a := range e.Args {
		args[i] = in.eval(a, env)
	}
	in.lastLine, in.lastCol = e.Line, e.Col
	switch f := fn.(type) {
	case *Func:
		return in.call(f, args)
	case *Builtin:
		if f.Name == "assert" && len(args) > 0 {
			if !truthy(args[0]) {
				msg := "Assertion failed"
				if len(args) > 1 && !isUndef(args[1]) {
					msg = jsString(args[1])
				}
				throwAt(e.Line, e.Col, "AssertionError", "%s", msg)
			}
			return Undef
		}
		return f.Fn(in, args)
	}
	name := "undefined"
	if id, ok := e.Fn.(*Ident); ok {
		name = id.Name
	}
	throwAt(e.Line, e.Col, "TypeError", "%s is not a function", name)
	return nil
}

func (in *Interp) evalBin(e *BinOp, env *Env) Value {
	switch e.Op {
	case "and":
		l := in.eval(e.L, env)
		if !truthy(l) {
			return l
		}
		return in.eval(e.R, env)
	case "or":
		l := in.eval(e.L, env)
		if truthy(l) {
			return l
		}
		return in.eval(e.R, env)
	}
	l := in.eval(e.L, env)
	r := in.eval(e.R, env)
	if lf, ok := l.(float64); ok {
		if rf, ok := r.(float64); ok { // fast path
			switch e.Op {
			case "+":
				return lf + rf
			case "-":
				return lf - rf
			case "*":
				return lf * rf
			case "/":
				return lf / rf
			case "<":
				return lf < rf
			case "<=":
				return lf <= rf
			case ">":
				return lf > rf
			case ">=":
				return lf >= rf
			case "==":
				return lf == rf
			case "!=":
				return lf != rf
			}
		}
	}
	switch e.Op {
	case "+", "-", "*", "/", "%", "**":
		in.lastLine, in.lastCol = e.Line, e.Col
		return arith(e.Op, l, r)
	case "==":
		return equalValues(l, r)
	case "!=":
		return !equalValues(l, r)
	case "<":
		lt, _, _ := cmpValues(l, r)
		return lt
	case ">":
		_, gt, _ := cmpValues(l, r)
		return gt
	case "<=":
		_, gt, ok := cmpValues(l, r)
		return ok && !gt
	case ">=":
		lt, _, ok := cmpValues(l, r)
		return ok && !lt
	case "in":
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
	throwAt(e.Line, e.Col, "RuntimeError", "Unknown operator: %s", e.Op)
	return nil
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
		return o.Get(in, idx)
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
		return o.Get(in, prop)
	case *Regex:
		return o.member(prop)
	case string:
		if v := stringMember(o, prop); v != nil {
			return v
		}
		return nil
	case *Array:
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
