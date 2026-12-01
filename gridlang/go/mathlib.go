package main

import (
	"bufio"
	"image/color"
	"math"
	"math/big"
	"os"
)

func rgbaOf(c [4]uint8) color.RGBA { return color.RGBA{c[0], c[1], c[2], c[3]} }

func newStdin() *bufio.Reader { return bufio.NewReader(os.Stdin) }

func integerArgs(name string, vals ...Value) []*big.Int {
	out := make([]*big.Int, len(vals))
	for i, v := range vals {
		switch x := v.(type) {
		case *big.Int:
			out[i] = x
		case float64:
			if !isSafeInt(x) {
				throwf("math.%s() requires safe integers or BigInts", name)
			}
			out[i] = big.NewInt(int64(x))
		default:
			throwf("math.%s() requires safe integers or BigInts", name)
		}
	}
	return out
}

func integerResult(v *big.Int, inputs ...Value) Value {
	for _, in := range inputs {
		if _, ok := in.(*big.Int); ok {
			return v
		}
	}
	if v.Cmp(maxSafe) > 0 || v.Cmp(minSafe) < 0 {
		return v
	}
	return float64(v.Int64())
}

func createMath() *Map {
	m := NewMap()
	add := func(name string, fn func(a []Value) Value) {
		m.Set(name, &Builtin{Name: name, Fn: func(in *Interp, a []Value) Value { return fn(a) }})
	}
	add("gcd", func(a []Value) Value {
		x := integerArgs("gcd", arg(a, 0), arg(a, 1))
		return integerResult(new(big.Int).GCD(nil, nil, new(big.Int).Abs(x[0]), new(big.Int).Abs(x[1])), a[0], a[1])
	})
	add("lcm", func(a []Value) Value {
		x := integerArgs("lcm", arg(a, 0), arg(a, 1))
		g := new(big.Int).GCD(nil, nil, new(big.Int).Abs(x[0]), new(big.Int).Abs(x[1]))
		r := new(big.Int)
		if g.Sign() != 0 {
			r.Div(x[0], g)
			r.Mul(r, x[1])
		}
		return integerResult(r.Abs(r), a[0], a[1])
	})
	add("modPow", func(a []Value) Value {
		x := integerArgs("modPow", arg(a, 0), arg(a, 1), arg(a, 2))
		if x[1].Sign() < 0 || x[2].Sign() <= 0 {
			throwf("math.modPow() requires a non-negative exponent and positive modulus")
		}
		b := new(big.Int).Mod(x[0], x[2])
		return integerResult(new(big.Int).Exp(b, x[1], x[2]), a[0], a[1], a[2])
	})
	add("modInverse", func(a []Value) Value {
		x := integerArgs("modInverse", arg(a, 0), arg(a, 1))
		if x[1].Cmp(big.NewInt(1)) <= 0 {
			throwf("math.modInverse() requires a modulus greater than 1")
		}
		v := new(big.Int).Mod(x[0], x[1])
		r := new(big.Int).ModInverse(v, x[1])
		if r == nil {
			throwf("math.modInverse() requires coprime values")
		}
		return integerResult(r, a[0], a[1])
	})
	add("isPrime", func(a []Value) Value {
		x := integerArgs("isPrime", arg(a, 0))
		return x[0].Sign() > 0 && x[0].ProbablyPrime(20)
	})
	add("primes", func(a []Value) Value {
		x := integerArgs("primes", arg(a, 0))
		if x[0].Cmp(big.NewInt(4294967294)) > 0 {
			throwf("math.primes() limit is too large to enumerate")
		}
		if x[0].Cmp(big.NewInt(2)) < 0 {
			return newArr(nil)
		}
		n := int(x[0].Int64())
		comp := make([]bool, n+1)
		for i := 2; i <= n/i; i++ {
			if !comp[i] {
				for j := i * i; j <= n; j += i {
					comp[j] = true
				}
			}
		}
		_, isBig := arg(a, 0).(*big.Int)
		var out []Value
		for i := 2; i <= n; i++ {
			if !comp[i] {
				if isBig {
					out = append(out, big.NewInt(int64(i)))
				} else {
					out = append(out, float64(i))
				}
			}
		}
		return newArr(out)
	})
	add("isqrt", func(a []Value) Value {
		x := integerArgs("isqrt", arg(a, 0))
		if x[0].Sign() < 0 {
			throwf("math.isqrt() requires a non-negative integer")
		}
		return integerResult(new(big.Int).Sqrt(x[0]), a[0])
	})
	add("factorial", func(a []Value) Value {
		x := integerArgs("factorial", arg(a, 0))
		if x[0].Sign() < 0 {
			throwf("math.factorial() requires a non-negative integer")
		}
		if !x[0].IsInt64() || x[0].Int64() > 200000 {
			throwf("math.factorial() argument is too large")
		}
		return integerResult(new(big.Int).MulRange(1, x[0].Int64()), a[0])
	})
	add("choose", func(a []Value) Value {
		x := integerArgs("choose", arg(a, 0), arg(a, 1))
		if x[0].Sign() < 0 || x[1].Sign() < 0 || x[1].Cmp(x[0]) > 0 {
			throwf("math.choose() requires 0 <= k <= n")
		}
		return integerResult(new(big.Int).Binomial(x[0].Int64(), x[1].Int64()), a[0], a[1])
	})
	_ = math.Pi
	return m
}
