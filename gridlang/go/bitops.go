package main

import (
	"math"
	"math/big"
)

// Bitwise operators work on integers with arbitrary-precision two's-complement
// semantics (like Python). Numbers in -> a number out while it stays a safe integer,
// otherwise a BigInt; a BigInt operand always gives a BigInt.
// Precedence (Python's): comparison < | < ^ < & < << >> < + -.

const maxShift = 1 << 20

func bitInt(v Value, op string) (*big.Int, bool) {
	switch x := v.(type) {
	case float64:
		if x != math.Trunc(x) || math.IsInf(x, 0) || math.IsNaN(x) {
			throwf("Bitwise '%s' needs integers, got %s", op, numStr(x))
		}
		if math.Abs(x) < 1<<62 {
			return big.NewInt(int64(x)), false
		}
		b, _ := new(big.Float).SetFloat64(x).Int(nil)
		return b, false
	case *big.Int:
		return x, true
	case bool:
		if x {
			return big.NewInt(1), false
		}
		return big.NewInt(0), false
	}
	throwf("Bitwise '%s' needs integers, got %s", op, jsString(v))
	return nil, false
}

func bitResult(r *big.Int, big_ bool) Value {
	if !big_ && r.IsInt64() {
		if i := r.Int64(); i >= -9007199254740991 && i <= 9007199254740991 {
			return float64(i)
		}
	}
	return r
}

func bitop(op string, a, b Value) Value {
	x, xb := bitInt(a, op)
	y, yb := bitInt(b, op)
	r := new(big.Int)
	switch op {
	case "&":
		r.And(x, y)
	case "|":
		r.Or(x, y)
	case "^":
		r.Xor(x, y)
	case "<<", ">>":
		if y.Sign() < 0 {
			throwf("Negative shift count")
		}
		if !y.IsInt64() || y.Int64() > maxShift {
			if op == ">>" {
				if x.Sign() < 0 {
					return bitResult(big.NewInt(-1), xb || yb)
				}
				return bitResult(big.NewInt(0), xb || yb)
			}
			throwf("Shift count too large")
		}
		if op == "<<" {
			r.Lsh(x, uint(y.Int64()))
		} else {
			r.Rsh(x, uint(y.Int64())) // arithmetic (floors toward -inf)
		}
	}
	return bitResult(r, xb || yb)
}

func bitNot(a Value) Value {
	x, xb := bitInt(a, "~")
	return bitResult(new(big.Int).Not(x), xb)
}
