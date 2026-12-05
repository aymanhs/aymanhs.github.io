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
		{`print(sum([1,2,3]), sum(Set([4,5])), sum([]))`, "6 9 0"},
		{`print(min([3,1]), max(Set([3,1])), min(2,5))`, "1 3 2"},
		{`print("abc"[-1], [1,2,3][-1], [1,2,3][-4])`, "c 3 undefined"},
		{`a=[1,2,3]; a[-1]=9; print(a)`, "[1, 2, 9]"},
		{`print("abcd"[0:-1], "abcd"[1:], "abcd"[:2], [1,2,3][1:])`, "abc bcd ab [2, 3]"},
		{`print(3 not in [1,2], 1 not in [1,2])`, "true false"},
		{`s=Set(); print(s.add(1), s.add(1), len(s))`, "true false 1"},
		{`print(int("ff",16), int("17",8), to_base(255,2), to_base(8,8))`, "255 15 11111111 10"},
		{`print(divmod(7,2), divmod(-7,2))`, "[3, 1] [-4, 1]"},
		{`print(ints("a 1 b -22"), words(" a  b "))`, "[1, -22] [a, b]"},
		{`print(keys(reach([0], func(v) { return [v+1] }, 3)))`, "[0, 1, 2, 3]"},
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
		if got := strings.TrimSpace(buf.String()); err != nil || got != c.want {
			t.Errorf("%s\n want %q\n got  %q (err %v)", c.src, c.want, got, err)
		}
	}
}
