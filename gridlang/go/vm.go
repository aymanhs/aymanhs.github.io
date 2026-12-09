package main

import (
	"math/big"
	"strings"
)

// frame is one active function call (or the main chunk).
type frame struct {
	proto *Proto
	scope *Scope // nil for the main chunk
	ip    int
	base  int // value-stack height when the call started (callee and args already removed)
}

// iter is the state of a for-in loop, kept on the value stack.
type iter struct {
	arr            *Array
	i              int
	m              *Map
	keys           []Value
	runes          []rune
	it             *Iter
	kind           uint8 // 0 array, 1 map, 2 string, 3 numeric range, 4 lazy Iter
	cur, end, step float64
}

func undefinedVar(name string, line, col int32) {
	if name == "f" {
		throwAt(int(line), int(col), "RuntimeError", "Undefined variable: f. Did you mean to use an f-string? F-strings require no space between 'f' and the quote: f\"...\" not f \"...\"")
	}
	throwAt(int(line), int(col), "RuntimeError", "Undefined variable: %s", name)
}

// lookupName resolves a name through the scope chain: own slot, enclosing function scopes, globals.
func (in *Interp) lookupName(id, own int32, vals []slot, sc *Scope) (slot, bool) {
	if own >= 0 && vals[own].v != unset {
		return vals[own], true
	}
	if sc != nil {
		for s := sc.parent; s != nil; s = s.parent {
			for i, sid := range s.proto.slotNames {
				if sid == id && s.vals[i].v != unset {
					return s.vals[i], true
				}
			}
		}
	}
	if v := in.gtab[id]; v.v != unset {
		return v, true
	}
	return slot{}, false
}

func (in *Interp) storeName(id, own int32, v slot, vals []slot, sc *Scope) {
	if own >= 0 && vals[own].v != unset {
		vals[own] = v
		return
	}
	if sc != nil {
		for s := sc.parent; s != nil; s = s.parent {
			for i, sid := range s.proto.slotNames {
				if sid == id && s.vals[i].v != unset {
					s.vals[i] = v
					return
				}
			}
		}
	}
	if in.gtab[id].v != unset {
		in.gtab[id] = v
		return
	}
	vals[own] = v
}

func (in *Interp) makeIter(v Value, line, col int32) *iter {
	switch o := v.(type) {
	case *Set:
		return &iter{arr: newArr(o.Values())}
	case *Counter:
		return in.makeIter(o.m, line, col)
	case *Array:
		return &iter{arr: o}
	case *Iter:
		return &iter{kind: 4, it: o}
	case *Grid: // iterates rows
		return &iter{arr: &Array{A: o.Data}}
	case *Map:
		return &iter{kind: 1, m: o, keys: o.Keys()}
	case string:
		return &iter{kind: 2, runes: []rune(o)}
	}
	if sn, ok := v.(interface{ snapshot() []Value }); ok {
		return &iter{arr: newArr(sn.snapshot())}
	}
	throwAt(int(line), int(col), "RuntimeError", "For loop requires an iterable")
	return nil
}

// run executes frames until the frame stack drops back to stopDepth; it returns the value
// returned by the frame that brought it there.
//
// Ops that can re-enter the VM (builtin calls, map default factories) must store the live stack
// in in.stack first and reload stack and fr afterwards: nested runs share in.stack and may
// reallocate both it and in.frames.
func (in *Interp) run(stopDepth int) Value {
	stack := in.stack
	fr := &in.frames[len(in.frames)-1]
	proto := fr.proto
	code := proto.code
	consts := proto.cs
	var vals []slot
	var sc *Scope
	if fr.scope != nil {
		sc = fr.scope
		vals = sc.vals
	}
	ip := fr.ip
	gtab := in.gtab

	for {
		ins := code[ip]
		ip++
		switch ins.op {
		case opConst:
			stack = append(stack, consts[ins.a])
		case opNull:
			stack = append(stack, slot{})
		case opTrue:
			stack = append(stack, slot{v: true})
		case opFalse:
			stack = append(stack, slot{v: false})
		case opUndef:
			stack = append(stack, slot{v: Undef})
		case opLoadLocal:
			v := vals[ins.a]
			if v.v == unset {
				undefinedVar(in.names[proto.slotNames[ins.a]], proto.lines[ip-1], proto.cols[ip-1])
			}
			stack = append(stack, v)
		case opStoreLocal:
			vals[ins.a] = stack[len(stack)-1]
			stack = stack[:len(stack)-1]
		case opLoadGlobal:
			v := gtab[ins.a]
			if v.v == unset {
				undefinedVar(in.names[ins.a], proto.lines[ip-1], proto.cols[ip-1])
			}
			stack = append(stack, v)
		case opStoreGlobal:
			gtab[ins.a] = stack[len(stack)-1]
			stack = stack[:len(stack)-1]
		case opLoadName:
			v, ok := in.lookupName(ins.a, ins.b, vals, sc)
			if !ok {
				undefinedVar(in.names[ins.a], proto.lines[ip-1], proto.cols[ip-1])
			}
			stack = append(stack, v)
		case opStoreGuard:
			in.lastLine, in.lastCol = int(proto.lines[ip-1]), int(proto.cols[ip-1])
			throwf("Cannot overwrite builtin '%s'", in.names[ins.a])
		case opStoreName:
			in.storeName(ins.a, ins.b, stack[len(stack)-1], vals, sc)
			stack = stack[:len(stack)-1]
		case opPop:
			stack = stack[:len(stack)-1]
		case opDup:
			stack = append(stack, stack[len(stack)-1])

		case opAdd, opSub, opMul, opDiv, opMod, opLt, opLe, opGt, opGe, opEq, opNe:
			n := len(stack) - 1
			l, r := stack[n-1], stack[n]
			stack = stack[:n]
			if l.v == numTag && r.v == numTag {
				lf, rf := l.f, r.f
				switch ins.op {
				case opAdd:
					stack[n-1] = slot{numTag, lf + rf}
				case opSub:
					stack[n-1] = slot{numTag, lf - rf}
				case opMul:
					stack[n-1] = slot{numTag, lf * rf}
				case opDiv:
					stack[n-1] = slot{numTag, lf / rf}
				case opMod:
					stack[n-1] = slot{numTag, jsMod(lf, rf)}
				case opLt:
					stack[n-1] = slot{v: lf < rf}
				case opLe:
					stack[n-1] = slot{v: lf <= rf}
				case opGt:
					stack[n-1] = slot{v: lf > rf}
				case opGe:
					stack[n-1] = slot{v: lf >= rf}
				case opEq:
					stack[n-1] = slot{v: lf == rf}
				case opNe:
					stack[n-1] = slot{v: lf != rf}
				}
				continue
			}
			in.lastLine, in.lastCol = int(proto.lines[ip-1]), int(proto.cols[ip-1])
			stack[n-1] = fromValue(binSlow(ins.op, l.value(), r.value()))
		case opPow, opIn, opFloorDiv, opBAnd, opBOr, opBXor, opShl, opShr:
			n := len(stack) - 1
			l, r := stack[n-1], stack[n]
			stack = stack[:n]
			in.lastLine, in.lastCol = int(proto.lines[ip-1]), int(proto.cols[ip-1])
			stack[n-1] = fromValue(binSlow(ins.op, l.value(), r.value()))
		case opNeg:
			n := len(stack) - 1
			if stack[n].v == numTag {
				stack[n].f = -stack[n].f
			} else {
				stack[n] = fromValue(negate(stack[n].v))
			}
		case opBNot:
			n := len(stack) - 1
			in.lastLine, in.lastCol = int(proto.lines[ip-1]), int(proto.cols[ip-1])
			stack[n] = fromValue(bitNot(stack[n].value()))
		case opNot:
			n := len(stack) - 1
			stack[n] = slot{v: !truthyS(stack[n])}

		case opJump:
			ip = int(ins.a)
		case opJumpIfFalse:
			v := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			if b, ok := v.v.(bool); ok {
				if !b {
					ip = int(ins.a)
				}
			} else if !truthyS(v) {
				ip = int(ins.a)
			}
		case opJumpIfFalseK:
			if !truthyS(stack[len(stack)-1]) {
				ip = int(ins.a)
			} else {
				stack = stack[:len(stack)-1]
			}
		case opJumpIfNotNullK:
			if v := stack[len(stack)-1].v; v != nil && !isUndef(v) {
				ip = int(ins.a)
			} else {
				stack = stack[:len(stack)-1]
			}
		case opJumpIfTrueK:
			if truthyS(stack[len(stack)-1]) {
				ip = int(ins.a)
			} else {
				stack = stack[:len(stack)-1]
			}

		case opCall:
			argc := int(ins.a)
			base := len(stack) - argc - 1
			fn := stack[base].v
			line, col := proto.lines[ip-1], proto.cols[ip-1]
			in.lastLine, in.lastCol = int(line), int(col)
			switch f := fn.(type) {
			case *Func:
				fr.ip = ip
				in.pushFrame(f, stack[base+1:], base)
				stack = stack[:base]
				fr = &in.frames[len(in.frames)-1]
				proto = fr.proto
				code, consts = proto.code, proto.cs
				sc = fr.scope
				vals = sc.vals
				ip = 0
			case *Builtin:
				args := make([]Value, argc)
				for i := range args {
					args[i] = stack[base+1+i].value()
				}
				stack = stack[:base]
				if f == in.assertFn && argc > 0 {
					if !truthy(args[0]) {
						msg := "Assertion failed"
						if argc > 1 && !isUndef(args[1]) {
							msg = jsString(args[1])
						}
						throwAt(int(line), int(col), "AssertionError", "%s", msg)
					}
					stack = append(stack, slot{v: Undef})
					continue
				}
				in.stack = stack
				res := f.Fn(in, args)
				stack = append(in.stack, fromValue(res))
				fr = &in.frames[len(in.frames)-1] // nested runs may have reallocated in.frames
			default:
				name := "undefined"
				if ins.b >= 0 {
					name = proto.consts[ins.b].(string)
				}
				if strings.HasPrefix(name, ".") {
					throwAt(int(line), int(col), "TypeError", "member '%s' is not a function", name[1:])
				}
				throwAt(int(line), int(col), "TypeError", "%s is not a function", name)
			}
		case opReturn:
			res := stack[len(stack)-1]
			in.depth--
			stack = stack[:fr.base]
			if !fr.proto.hasClosures && fr.scope != nil { // nothing can hold this scope: recycle it
				fr.scope.parent = nil
				in.scopePool = append(in.scopePool, fr.scope)
			}
			in.frames = in.frames[:len(in.frames)-1]
			if len(in.frames) == stopDepth {
				in.stack = stack
				return res.value()
			}
			stack = append(stack, res)
			fr = &in.frames[len(in.frames)-1]
			proto = fr.proto
			code, consts = proto.code, proto.cs
			sc = fr.scope
			if sc != nil {
				vals = sc.vals
			} else {
				vals = nil
			}
			ip = fr.ip
		case opMakeFunc:
			stack = append(stack, slot{v: &Func{Name: proto.protos[ins.a].name, Proto: proto.protos[ins.a], Scope: sc}})

		case opArray:
			n := int(ins.a)
			out := make([]Value, n)
			for i := range out {
				out[i] = stack[len(stack)-n+i].value()
			}
			stack = stack[:len(stack)-n]
			stack = append(stack, slot{v: newArr(out)})
		case opMap:
			n := int(ins.a)
			m := NewMap()
			kv := stack[len(stack)-2*n:]
			for i := 0; i < n; i++ {
				m.Set(kv[2*i].v, kv[2*i+1].value())
			}
			stack = stack[:len(stack)-2*n]
			stack = append(stack, slot{v: m})
		case opIndex:
			n := len(stack) - 1
			obj, idx := stack[n-1], stack[n]
			stack = stack[:n]
			if arr, ok := obj.v.(*Array); ok && idx.v == numTag {
				if i := int(idx.f); idx.f >= 0 && float64(i) == idx.f && i < len(arr.A) {
					stack[n-1] = fromValue(arr.A[i])
					continue
				}
			}
			in.stack = stack
			in.lastLine, in.lastCol = int(proto.lines[ip-1]), int(proto.cols[ip-1])
			r := in.indexGet(obj.value(), idx.value())
			stack = in.stack
			fr = &in.frames[len(in.frames)-1]
			stack[n-1] = fromValue(r)
		case opStoreIndex:
			n := len(stack) - 1
			obj, idx, val := stack[n-2], stack[n-1], stack[n]
			stack = stack[:n-1]
			if arr, ok := obj.v.(*Array); ok && idx.v == numTag {
				if i := int(idx.f); idx.f >= 0 && float64(i) == idx.f && i < len(arr.A) {
					arr.A[i] = val.value()
					stack[n-2] = val
					continue
				}
			}
			in.stack = stack
			in.indexSet(obj.value(), idx.value(), val.value(), P{int(proto.lines[ip-1]), int(proto.cols[ip-1])})
			stack = in.stack
			fr = &in.frames[len(in.frames)-1]
			stack[n-2] = val
		case opGetMember:
			n := len(stack) - 1
			in.stack = stack
			in.lastLine, in.lastCol = int(proto.lines[ip-1]), int(proto.cols[ip-1])
			r := in.memberGet(stack[n].value(), proto.consts[ins.a].(string))
			stack = in.stack
			fr = &in.frames[len(in.frames)-1]
			stack[n] = fromValue(r)
		case opStoreMember:
			n := len(stack) - 1
			obj, val := stack[n-1], stack[n]
			stack = stack[:n]
			in.memberSet(obj.value(), proto.consts[ins.a].(string), val.value(), P{int(proto.lines[ip-1]), int(proto.cols[ip-1])})
			stack[n-1] = val
		case opFProp:
			n := len(stack) - 1
			prop := proto.consts[ins.a].(string)
			switch o := stack[n].v.(type) {
			case *Map:
				in.stack = stack
				r := o.Get(in, prop)
				stack = in.stack
				fr = &in.frames[len(in.frames)-1]
				stack[n] = fromValue(r)
			case nil, undefinedT, bool, string, *big.Int:
				stack[n] = slot{v: Undef}
			default:
				if stack[n].v == numTag {
					stack[n] = slot{v: Undef}
				} else {
					stack[n] = fromValue(in.propOfObject(o, prop))
				}
			}
		case opToStr:
			n := len(stack) - 1
			if stack[n].v == numTag {
				stack[n] = slot{v: numStr(stack[n].f)}
			} else {
				stack[n] = slot{v: toStr(stack[n].v)}
			}
		case opConcat:
			n := int(ins.a)
			var sb strings.Builder
			for _, v := range stack[len(stack)-n:] {
				sb.WriteString(v.v.(string))
			}
			stack = stack[:len(stack)-n]
			stack = append(stack, slot{v: sb.String()})
		case opRegex:
			in.lastLine, in.lastCol = int(proto.lines[ip-1]), int(proto.cols[ip-1])
			stack = append(stack, slot{v: in.newRegex(proto.consts[ins.a].(string))})

		case opGetIter:
			n := len(stack) - 1
			stack[n] = slot{v: in.makeIter(stack[n].value(), proto.lines[ip-1], proto.cols[ip-1])}
		case opRangeIter:
			argc := int(ins.a)
			base := len(stack) - argc - 1
			in.lastLine, in.lastCol = int(proto.lines[ip-1]), int(proto.cols[ip-1])
			if f, ok := stack[base].v.(*Builtin); ok && f == in.rangeFn && rangeArgsNumeric(stack[base+1:]) {
				a := stack[base+1:]
				s, e, st := 0.0, a[0].f, 1.0
				if argc >= 2 {
					s, e = a[0].f, a[1].f
				}
				if argc == 3 {
					st = a[2].f
				}
				if st == 0 {
					throwf("range() step cannot be zero")
				}
				stack = stack[:base]
				stack = append(stack, slot{v: &iter{kind: 3, cur: s, end: e, step: st}})
				continue
			}
			args := make([]Value, argc)
			for i := range args {
				args[i] = stack[base+1+i].value()
			}
			fnv := stack[base].value()
			stack = stack[:base]
			in.stack = stack
			res := in.call(fnv, args)
			stack = in.stack
			fr = &in.frames[len(in.frames)-1]
			stack = append(stack, slot{v: in.makeIter(res, proto.lines[ip-1], proto.cols[ip-1])})
		case opForIter:
			it := stack[len(stack)-1].v.(*iter)
			switch it.kind {
			case 3:
				if (it.step > 0 && !(it.cur < it.end)) || (it.step < 0 && !(it.cur > it.end)) {
					stack = stack[:len(stack)-1]
					ip = int(ins.a)
					continue
				}
				if it.i >= 1<<27 {
					throwf("range() too large")
				}
				v := slot{numTag, it.cur}
				if ins.b == 1 {
					stack = append(stack, slot{numTag, float64(it.i)}, v)
				} else {
					stack = append(stack, v)
				}
				it.i++
				it.cur += it.step
			case 0:
				if it.i >= len(it.arr.A) {
					stack = stack[:len(stack)-1]
					ip = int(ins.a)
					continue
				}
				v := fromValue(it.arr.A[it.i])
				if ins.b == 1 {
					stack = append(stack, slot{numTag, float64(it.i)}, v)
				} else {
					stack = append(stack, v)
				}
				it.i++
			case 1:
				if it.i >= len(it.keys) {
					stack = stack[:len(stack)-1]
					ip = int(ins.a)
					continue
				}
				k := it.keys[it.i]
				it.i++
				if ins.b == 1 {
					v, ok := it.m.Lookup(k)
					if !ok {
						v = Undef
					}
					stack = append(stack, fromValue(k), fromValue(v))
				} else {
					stack = append(stack, fromValue(k))
				}
			case 4:
				in.stack = stack
				in.lastLine, in.lastCol = int(proto.lines[ip-1]), int(proto.cols[ip-1])
				v, ok := it.it.next() // may call user code (map/filter)
				stack = in.stack
				fr = &in.frames[len(in.frames)-1]
				if !ok {
					stack = stack[:len(stack)-1]
					ip = int(ins.a)
					continue
				}
				if ins.b == 1 {
					stack = append(stack, slot{numTag, float64(it.i)}, fromValue(v))
				} else {
					stack = append(stack, fromValue(v))
				}
				it.i++
			default:
				if it.i >= len(it.runes) {
					stack = stack[:len(stack)-1]
					ip = int(ins.a)
					continue
				}
				ch := slot{v: string(it.runes[it.i])}
				if ins.b == 1 {
					stack = append(stack, slot{numTag, float64(it.i)}, ch)
				} else {
					stack = append(stack, ch)
				}
				it.i++
			}
		case opUnpack:
			n := len(stack) - 1
			arr, ok := stack[n].v.(*Array)
			if !ok {
				throwAt(int(proto.lines[ip-1]), int(proto.cols[ip-1]), "TypeError", "Multiple assignment requires an array or iterable on the right side")
			}
			stack = stack[:n]
			for i := int(ins.a) - 1; i >= 0; i-- {
				if i < len(arr.A) {
					stack = append(stack, fromValue(arr.A[i]))
				} else {
					stack = append(stack, slot{})
				}
			}
		case opHalt:
			in.stack = stack[:0]
			in.frames = in.frames[:0]
			return nil
		}
	}
}

// rangeArgsNumeric reports whether every range() argument is a plain number.
func rangeArgsNumeric(a []slot) bool {
	for _, s := range a {
		if s.v != numTag {
			return false
		}
	}
	return true
}
