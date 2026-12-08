package main

import (
	"bufio"
	"bytes"
	"strings"
	"testing"
)

// Go-only features (not in the JS port); see "Known differences" in CLAUDE.md.
func TestExtras(t *testing.T) {
	cases := []struct{ src, want string }{
		{`print([1,2,3].sum(), Set([4,5]).sum(), [].sum())`, "6 9 0"},
		{`print(min([3,1]), max(Set([3,1])), min(2,5))`, "1 3 2"},
		{`print("abc"[-1], [1,2,3][-1], [1,2,3][-4])`, "c 3 undefined"},
		{`a=[1,2,3]; a[-1]=9; print(a)`, "[1, 2, 9]"},
		{`print("abcd"[0:-1], "abcd"[1:], "abcd"[:2], [1,2,3][1:])`, "abc bcd ab [2, 3]"},
		{`print(3 not in [1,2], 1 not in [1,2])`, "true false"},
		{`s=Set(); print(s.add(1), s.add(1), s.len())`, "true false 1"},
		{`print(int("ff",16), int("17",8), (255).toBase(2), (8).toBase(8))`, "255 15 11111111 10"},
		{`print((7).divmod(2), (-7).divmod(2))`, "[3, 1] [-4, 1]"},
		{`print("a 1 b -22".ints(), " a  b ".words())`, "[1, -22] [a, b]"},
		{`print(reach([0], func(v) { return [v+1] }, 3).keys())`, "[0, 1, 2, 3]"},
		// method-only builtins (no globals), mutators return null, -ed variants copy
		{`print(len([1]))`, "ERR"},
		{`a=[3,1,2]; print(a.push(4), a.sort(), a)`, "null null [1, 2, 3, 4]"},
		{`a=[3,1,2]; b=a.sorted(); print(a, b, a.reversed(), a)`, "[3, 1, 2] [1, 2, 3] [2, 1, 3] [3, 1, 2]"},
		{`a=[1,2,3]; print(a.reverse(), a, a.remove(2), a.remove(9), a.pop(), a)`, "null [3] true false 1 [3]"},
		{`print("abc".reversed(), "a,b".split(","), (-3).abs(), (2).pow(10), (7.5).floor(), "ab".startsWith("a"))`, "cba [a, b] 3 1024 7 true"},
		{`m={a:1,b:2}; print(m.keys(), m.values(), m.len(), m.remove("a"), m.len())`, "[a, b] [1, 2] 2 true 1"},
		{`m={len:5}; print(m.len)`, "5"},
		{`print(Set([1,2]).len(), [1,2].any(func(x) { return x > 1 }), [1,2].all())`, "2 true true"},
		{`r = reach([1], func(v) { return v < 8 ? [v*2, v*2] : [] }); print(r)`, "{1: 0, 2: 1, 4: 2, 8: 3}"},
	}
	for _, c := range cases {
		src := strings.ReplaceAll(c.src, "; ", "\n")
		var buf bytes.Buffer
		in := NewInterp(NewSurface())
		in.out = bufio.NewWriter(&buf)
		in.inputLoaded = true
		prog, err := Parse(src)
		if err == nil {
			err = in.Run(prog)
		}
		in.out.Flush()
		if c.want == "ERR" {
			if err == nil {
				t.Errorf("%s: expected an error", c.src)
			}
			continue
		}
		if got := strings.TrimSpace(buf.String()); err != nil || got != c.want {
			t.Errorf("%s\n want %q\n got  %q (err %v)", c.src, c.want, got, err)
		}
	}
}
