package main

import (
	"math"
	"math/big"
	"testing"
)

func arr(v ...Value) *Array { return newArr(v) }

func TestArrayKeyEquality(t *testing.T) {
	m1, m2 := NewMap(), NewMap()
	same := [][2]Value{
		{arr(), arr()},
		{arr(1.0, 2.0), arr(1.0, 2.0)},
		{arr(1.0), arr(big.NewInt(1))},
		{arr(0.5, "x"), arr(0.5, "x")},
		{arr(arr(1.0), arr(2.0, 3.0)), arr(arr(1.0), arr(2.0, 3.0))},
		{arr(&Point{X: 1, Y: 2}), arr(&Point{X: 1, Y: 2})},
		{arr(m1), arr(m1)},
		{arr(nil, true, false), arr(nil, true, false)},
		{arr(1e21), arr(new(big.Int).Exp(big.NewInt(10), big.NewInt(21), nil))},
		{arr(0.0), arr(negZero())},
	}
	for i, p := range same {
		if mkey(p[0]) != mkey(p[1]) {
			t.Errorf("same[%d]: keys differ: %q vs %q", i, mkey(p[0]), mkey(p[1]))
		}
	}
	diff := [][2]Value{
		{arr(), arr(arr())},
		{arr(arr()), arr(arr(), arr())},
		{arr(1.0, 2.0), arr(2.0, 1.0)},
		{arr(1.0), arr("1")},
		{arr(1.0), arr(true)},
		{arr(0.0), arr(false)},
		{arr(0.0), arr(nil)},
		{arr(0.0), arr("")},
		{arr("a,b"), arr("a", "b")},
		{arr("ab", "c"), arr("a", "bc")},
		{arr("1:a"), arr("a")},
		{arr(arr(1.0, 2.0), arr(3.0)), arr(arr(1.0), arr(2.0, 3.0))},
		{arr(arr(1.0, 2.0), 3.0), arr(1.0, arr(2.0, 3.0))},
		{arr(1.0, 2.0), &Point{X: 1, Y: 2}},
		{arr(m1), arr(m2)},
		{arr(sumF(0.1, 0.2)), arr(0.3)},
		{arr(1.5), arr(1.0)},
		{arr(nil), arr(Undef)},
	}
	for i, p := range diff {
		if mkey(p[0]) == mkey(p[1]) {
			t.Errorf("diff[%d]: keys collide: %q", i, mkey(p[0]))
		}
	}
}

func negZero() float64 { return math.Copysign(0, -1) }

func sumF(a, b float64) float64 { return a + b }

func TestArrayKeySnapshot(t *testing.T) {
	m := NewMap()
	a := arr(1.0, 2.0)
	m.Set(a, "v")
	a.A = append(a.A, 3.0) // mutate the stored key afterwards
	if !m.Has(arr(1.0, 2.0)) {
		t.Fatal("original contents must still find the entry")
	}
	if m.Has(arr(1.0, 2.0, 3.0)) {
		t.Fatal("mutated contents must not find the entry")
	}
	// force several compactions with the mutated key present
	for i := 0; i < 500; i++ {
		m.Set(arr(float64(i), "pad"), i)
	}
	for i := 0; i < 500; i++ {
		m.Delete(arr(float64(i), "pad"))
	}
	if m.Len() != 1 || !m.Has(arr(1.0, 2.0)) {
		t.Fatalf("entry lost after compaction: len=%d", m.Len())
	}
	if !m.Delete(arr(1.0, 2.0)) || m.Len() != 0 {
		t.Fatal("delete by original contents failed")
	}
}

func TestArrayKeyCycle(t *testing.T) {
	a := arr(1.0)
	a.A = append(a.A, a)
	defer func() {
		if recover() == nil {
			t.Fatal("expected an error for a cyclic array key")
		}
	}()
	NewMap().Set(a, 1.0)
}

func BenchmarkArrayKey(b *testing.B) {
	m := NewMap()
	for i := 0; i < b.N; i++ {
		k := arr(float64(i%1000), float64(i%97), "N")
		m.Set(k, 1.0)
		_ = m.Has(k)
	}
}
