package main

import (
	"bufio"
	"bytes"
	"os"
	"path/filepath"
	"strings"
	"testing"
)

// Golden tests: each testdata/conformance/N.grid was run through the original
// JS interpreter; N.out holds its output (plus ERROR if the script threw).
func TestConformance(t *testing.T) {
	files, _ := filepath.Glob("testdata/conformance/*.grid")
	if len(files) == 0 {
		t.Skip("no conformance data")
	}
	for _, f := range files {
		base := strings.TrimSuffix(f, ".grid")
		t.Run(filepath.Base(base), func(t *testing.T) {
			src, _ := os.ReadFile(f)
			want, _ := os.ReadFile(base + ".out")
			var buf bytes.Buffer
			in := NewInterp(NewSurface())
			in.out = bufio.NewWriter(&buf)
			if _, err := os.Stat(base + ".in"); err == nil {
				in.inputData, in.inputLoaded = string(mustRead(base+".in")), true
			} else {
				in.inputLoaded = true
			}
			named, _ := filepath.Glob(base + ".*.txt")
			for _, n := range named {
				name := strings.TrimSuffix(strings.TrimPrefix(filepath.Base(n), filepath.Base(base)+"."), ".txt")
				in.inputs[name] = string(mustRead(n))
			}
			errored := false
			prog, err := Parse(string(src))
			if err != nil {
				errored = true
			} else if err := in.Run(prog); err != nil {
				errored = true
			}
			in.out.Flush()
			got := strings.TrimRight(buf.String(), " \t\r\n")
			if errored {
				if got != "" {
					got += "\n"
				}
				got += "ERROR"
			}
			if strings.TrimRight(got, " \t\r\n") != strings.TrimRight(string(want), " \t\r\n") {
				t.Errorf("mismatch\n--- want\n%s\n--- got\n%s", want, got)
			}
		})
	}
}

func mustRead(p string) []byte { b, _ := os.ReadFile(p); return b }
