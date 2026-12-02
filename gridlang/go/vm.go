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
	arr   *Array
	i     int
	m     *Map
	keys  []Value
	runes []rune
	kind  uint8 // 0 array, 1 map, 2 string
}

func undefinedVar(name string, line, col int32) {
	if name == "f" {
		throwAt(int(line), int(col), "RuntimeError", "Undefined variable: f. Did you mean to use an f-string? F-strings require no space between 'f' and the quote: f\"...\" not f \"...\"")
	}
	throwAt(int(line), int(col), "RuntimeError", "Undefined variable: %s", name)
}

// lookupName resolves a name through the scope chain: own slot, enclosing function scopes, globals.
func (in *Interp) lookupName(id, own int32, vals []Value, sc *Scope) (Value, bool) {
	if own >= 0 && vals[own] != unset {
		return vals[own], true
	}
	if sc != nil {
		for s := sc.parent; s != nil; s = s.parent {
			for i, sid := range s.proto.slotNames {
				if sid == id && s.vals[i] != unset {
					return s.vals[i], true
				}
			}
		}
	}
	if v := in.gtab[id]; v != unset {
		return v, true
	}
	return nil, false
}

func (in *Interp) storeName(id, own int32, v Value, vals []Value, sc *Scope) {
	if own >= 0 && vals[own] != unset {
		vals[own] = v
		return
	}
	if sc != nil {
		for s := sc.parent; s != nil; s = s.parent {
			for i, sid := range s.proto.slotNames {
				if sid == id && s.vals[i] != unset {
					s.vals[i] = v
					return
				}
			}
		}
	}
	if in.gtab[id] != unset {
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
func (in *Interp) run(stopDepth int) Value {
	stack := in.stack
	fr := &in.frames[len(in.frames)-1]
	proto := fr.proto
	code := proto.code
	consts := proto.consts
	var vals []Value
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
			stack = append(stack, nil)
		case opTrue:
			stack = append(stack, true)
		case opFalse:
			stack = append(stack, false)
		case opUndef:
			stack = append(stack, Undef)
		case opLoadLocal:
			v := vals[ins.a]
			if v == unset {
				undefinedVar(in.names[proto.slotNames[ins.a]], proto.lines[ip-1], proto.cols[ip-1])
			}
			stack = append(stack, v)
		case opStoreLocal:
			vals[ins.a] = stack[len(stack)-1]
			stack = stack[:len(stack)-1]
		case opLoadGlobal:
			v := gtab[ins.a]
			if v == unset {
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
			if lf, ok := l.(float64); ok {
				if rf, ok := r.(float64); ok {
					switch ins.op {
					case opAdd:
						stack[n-1] = lf + rf
					case opSub:
						stack[n-1] = lf - rf
					case opMul:
						stack[n-1] = lf * rf
					case opDiv:
						stack[n-1] = lf / rf
					case opMod:
						stack[n-1] = jsMod(lf, rf)
					case opLt:
						stack[n-1] = lf < rf
					case opLe:
						stack[n-1] = lf <= rf
					case opGt:
						stack[n-1] = lf > rf
					case opGe:
						stack[n-1] = lf >= rf
					case opEq:
						stack[n-1] = lf == rf
					case opNe:
						stack[n-1] = lf != rf
					}
					continue
				}
			}
			in.lastLine, in.lastCol = int(proto.lines[ip-1]), int(proto.cols[ip-1])
			stack[n-1] = binSlow(ins.op, l, r)
		case opPow, opIn:
			n := len(stack) - 1
			l, r := stack[n-1], stack[n]
			stack = stack[:n]
			in.lastLine, in.lastCol = int(proto.lines[ip-1]), int(proto.cols[ip-1])
			stack[n-1] = binSlow(ins.op, l, r)
		case opNeg:
			n := len(stack) - 1
			stack[n] = negate(stack[n])
		case opNot:
			n := len(stack) - 1
			stack[n] = !truthy(stack[n])

		case opJump:
			ip = int(ins.a)
		case opJumpIfFalse:
			v := stack[len(stack)-1]
			stack = stack[:len(stack)-1]
			if b, ok := v.(bool); ok {
				if !b {
					ip = int(ins.a)
				}
			} else if !truthy(v) {
				ip = int(ins.a)
			}
		case opJumpIfFalseK:
			if !truthy(stack[len(stack)-1]) {
				ip = int(ins.a)
			} else {
				stack = stack[:len(stack)-1]
			}
		case opJumpIfTrueK:
			if truthy(stack[len(stack)-1]) {
				ip = int(ins.a)
			} else {
				stack = stack[:len(stack)-1]
			}

		case opCall:
			argc := int(ins.a)
			base := len(stack) - argc - 1
			fn := stack[base]
			line, col := proto.lines[ip-1], proto.cols[ip-1]
			in.lastLine, in.lastCol = int(line), int(col)
			switch f := fn.(type) {
			case *Func:
				fr.ip = ip
				in.pushFrame(f, stack[base+1:], base)
				stack = stack[:base]
				fr = &in.frames[len(in.frames)-1]
				proto = fr.proto
				code, consts = proto.code, proto.consts
				sc = fr.scope
				vals = sc.vals
				ip = 0
			case *Builtin:
				args := make([]Value, argc)
				copy(args, stack[base+1:])
				stack = stack[:base]
				if f == in.assertFn && argc > 0 {
					if !truthy(args[0]) {
						msg := "Assertion failed"
						if argc > 1 && !isUndef(args[1]) {
							msg = jsString(args[1])
						}
						throwAt(int(line), int(col), "AssertionError", "%s", msg)
					}
					stack = append(stack, Undef)
					continue
				}
				in.stack = stack
				res := f.Fn(in, args)
				stack = append(in.stack, res)
				fr = &in.frames[len(in.frames)-1] // nested runs may have reallocated in.frames
			default:
				name := "undefined"
				if ins.b >= 0 {
					name = consts[ins.b].(string)
				}
				throwAt(int(line), int(col), "TypeError", "%s is not a function", name)
			}
		case opReturn:
			res := stack[len(stack)-1]
			in.depth--
			base := fr.base
			stack = stack[:base]
			in.frames = in.frames[:len(in.frames)-1]
			if len(in.frames) == stopDepth {
				in.stack = stack
				return res
			}
			stack = append(stack, res)
			fr = &in.frames[len(in.frames)-1]
			proto = fr.proto
			code, consts = proto.code, proto.consts
			sc = fr.scope
			if sc != nil {
				vals = sc.vals
			} else {
				vals = nil
			}
			ip = fr.ip
		case opMakeFunc:
			stack = append(stack, &Func{Name: proto.protos[ins.a].name, Proto: proto.protos[ins.a], Scope: sc})

		case opArray:
			n := int(ins.a)
			out := make([]Value, n)
			copy(out, stack[len(stack)-n:])
			stack = stack[:len(stack)-n]
			stack = append(stack, newArr(out))
		case opMap:
			n := int(ins.a)
			m := NewMap()
			kv := stack[len(stack)-2*n:]
			for i := 0; i < n; i++ {
				m.Set(kv[2*i], kv[2*i+1])
			}
			stack = stack[:len(stack)-2*n]
			stack = append(stack, m)
		case opIndex:
			n := len(stack) - 1
			obj, idx := stack[n-1], stack[n]
			stack = stack[:n]
			if arr, ok := obj.(*Array); ok {
				if f, ok := idx.(float64); ok {
					if i := int(f); f >= 0 && float64(i) == f && i < len(arr.A) {
						stack[n-1] = arr.A[i]
						continue
					}
				}
			}
			in.stack = stack
			r := in.indexGet(obj, idx)
			stack = in.stack
			fr = &in.frames[len(in.frames)-1]
			stack[n-1] = r
		case opStoreIndex:
			n := len(stack) - 1
			obj, idx, val := stack[n-2], stack[n-1], stack[n]
			stack = stack[:n-1]
			if arr, ok := obj.(*Array); ok {
				if f, ok := idx.(float64); ok {
					if i := int(f); f >= 0 && float64(i) == f && i < len(arr.A) {
						arr.A[i] = val
						stack[n-2] = val
						continue
					}
				}
			}
			in.stack = stack
			in.indexSet(obj, idx, val, P{int(proto.lines[ip-1]), int(proto.cols[ip-1])})
			stack = in.stack
			fr = &in.frames[len(in.frames)-1]
			stack[n-2] = val
		case opGetMember:
			n := len(stack) - 1
			in.stack = stack
			r := in.memberGet(stack[n], consts[ins.a].(string))
			stack = in.stack
			fr = &in.frames[len(in.frames)-1]
			stack[n] = r
		case opStoreMember:
			n := len(stack) - 1
			obj, val := stack[n-1], stack[n]
			stack = stack[:n]
			in.memberSet(obj, consts[ins.a].(string), val, P{int(proto.lines[ip-1]), int(proto.cols[ip-1])})
			stack[n-1] = val
		case opFProp:
			n := len(stack) - 1
			prop := consts[ins.a].(string)
			switch o := stack[n].(type) {
			case *Map:
				in.stack = stack
				r := o.Get(in, prop)
				stack = in.stack
				fr = &in.frames[len(in.frames)-1]
				stack[n] = r
			case nil, undefinedT, bool, float64, string, *big.Int:
				stack[n] = Undef
			default:
				stack[n] = in.propOfObject(o, prop)
			}
		case opToStr:
			n := len(stack) - 1
			stack[n] = toStr(stack[n])
		case opConcat:
			n := int(ins.a)
			var sb strings.Builder
			for _, v := range stack[len(stack)-n:] {
				sb.WriteString(v.(string))
			}
			stack = stack[:len(stack)-n]
			stack = append(stack, sb.String())
		case opRegex:
			in.lastLine, in.lastCol = int(proto.lines[ip-1]), int(proto.cols[ip-1])
			stack = append(stack, in.newRegex(consts[ins.a].(string)))

		case opGetIter:
			n := len(stack) - 1
			stack[n] = in.makeIter(stack[n], proto.lines[ip-1], proto.cols[ip-1])
		case opForIter:
			it := stack[len(stack)-1].(*iter)
			switch it.kind {
			case 0:
				if it.i >= len(it.arr.A) {
					stack = stack[:len(stack)-1]
					ip = int(ins.a)
					continue
				}
				v := it.arr.A[it.i]
				if ins.b == 1 {
					stack = append(stack, float64(it.i), v)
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
					stack = append(stack, k, v)
				} else {
					stack = append(stack, k)
				}
			default:
				if it.i >= len(it.runes) {
					stack = stack[:len(stack)-1]
					ip = int(ins.a)
					continue
				}
				ch := string(it.runes[it.i])
				if ins.b == 1 {
					stack = append(stack, float64(it.i), ch)
				} else {
					stack = append(stack, ch)
				}
				it.i++
			}
		case opUnpack:
			n := len(stack) - 1
			arr, ok := stack[n].(*Array)
			if !ok {
				throwAt(int(proto.lines[ip-1]), int(proto.cols[ip-1]), "TypeError", "Multiple assignment requires an array or iterable on the right side")
			}
			stack = stack[:n]
			for i := int(ins.a) - 1; i >= 0; i-- {
				if i < len(arr.A) {
					stack = append(stack, arr.A[i])
				} else {
					stack = append(stack, nil)
				}
			}
		case opHalt:
			in.stack = stack[:0]
			in.frames = in.frames[:0]
			return nil
		}
	}
}
