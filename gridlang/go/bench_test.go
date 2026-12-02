package main

import (
	"bufio"
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// BenchmarkGrid runs ../bench/*.grid (shared with js/bench.js). Parsing is outside the
// timed region; every run's output must match the program's .out checksum.
//
//	go test -run xxx -bench Grid -benchtime 3x
func BenchmarkGrid(b *testing.B) {
	files, _ := filepath.Glob("../bench/*.grid")
	for _, f := range files {
		name := strings.TrimSuffix(filepath.Base(f), ".grid")
		b.Run(name, func(b *testing.B) {
			src, _ := os.ReadFile(f)
			want, _ := os.ReadFile(strings.TrimSuffix(f, ".grid") + ".out")
			prog, err := Parse(string(src))
			if err != nil {
				b.Fatal(err)
			}
			b.ResetTimer()
			for i := 0; i < b.N; i++ {
				var buf bytes.Buffer
				in := NewInterp(NewSurface())
				in.out = bufio.NewWriter(&buf)
				in.inputLoaded = true
				if err := in.Run(prog); err != nil {
					b.Fatal(err)
				}
				in.out.Flush()
				if strings.TrimSpace(buf.String()) != strings.TrimSpace(string(want)) {
					b.Fatalf("wrong output: %q want %q", buf.String(), want)
				}
			}
		})
	}
}
