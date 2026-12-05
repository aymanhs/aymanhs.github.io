package main

import (
	"fmt"
	"os"
	"strings"
	"sync"
)

const version = "0.1.0"

const usage = `gridlang - run GridLang scripts (headless by default)

usage: gridlang [flags] script.grid [input.txt]

flags:
  --ui            open a native window showing 2D/3D output
  --png FILE      save the final 2D/3D frame to FILE (headless export)
  --size WxH      PNG size for 3D export (default 800x600)
  --debug         enable debug() output
  --input NAME=FILE  register a named input for input_lines("NAME") (repeatable)
  --version

input: the optional second argument (or stdin) feeds input_string()/input_lines().
AoC runner: go/aoc/aoc [-t] DAY PART   (aoc new DAY to scaffold)
docs: README.md (language), go/CLAUDE.md (implementation)
`

func main() { os.Exit(run(os.Args[1:])) }

func run(args []string) int {
	var (
		ui     bool
		png    string
		size   = "800x600"
		debug  bool
		inputs = map[string]string{}
		pos    []string
	)
	for i := 0; i < len(args); i++ {
		a := args[i]
		next := func() string {
			if i+1 >= len(args) {
				fmt.Fprintf(os.Stderr, "flag %s needs a value\n", a)
				os.Exit(2)
			}
			i++
			return args[i]
		}
		switch {
		case a == "--ui":
			ui = true
		case a == "--png":
			png = next()
		case a == "--size":
			size = next()
		case a == "--debug":
			debug = true
		case a == "--input":
			kv := strings.SplitN(next(), "=", 2)
			if len(kv) != 2 {
				fmt.Fprintln(os.Stderr, "--input expects NAME=FILE")
				return 2
			}
			b, err := os.ReadFile(kv[1])
			if err != nil {
				fmt.Fprintln(os.Stderr, err)
				return 2
			}
			inputs[kv[0]] = string(b)
		case a == "--version":
			fmt.Println("gridlang", version)
			return 0
		case a == "-h" || a == "--help":
			fmt.Print(usage)
			return 0
		case strings.HasPrefix(a, "-") && a != "-":
			fmt.Fprintf(os.Stderr, "unknown flag %s\n\n%s", a, usage)
			return 2
		default:
			pos = append(pos, a)
		}
	}
	if len(pos) < 1 {
		fmt.Fprint(os.Stderr, usage)
		return 2
	}
	src, err := os.ReadFile(pos[0])
	if err != nil {
		fmt.Fprintf(os.Stderr, "Error: Script file not found: %s\n", pos[0])
		return 1
	}
	prog, err := Parse(string(src))
	if err != nil {
		fmt.Fprintln(os.Stderr, err)
		return 1
	}

	surf := NewSurface()
	in := NewInterp(surf)
	in.debug = debug
	in.inputs = inputs
	if len(pos) > 1 {
		in.inputFile = pos[1]
	}

	var runErr error
	runScript := func() {
		runErr = in.Run(prog)
		if runErr != nil {
			fmt.Fprintln(os.Stderr, runErr)
		}
	}

	if ui {
		done := make(chan struct{})
		var wg sync.WaitGroup
		wg.Add(1)
		go func() { defer wg.Done(); runScript(); close(done) }()
		uerr := RunUI(surf, "GridLang — "+pos[0], done, func() { in.stop.Store(true) })
		if uerr != nil {
			fmt.Fprintln(os.Stderr, "ui:", uerr)
		}
		in.stop.Store(true)
		wg.Wait()
	} else {
		runScript()
	}
	if png != "" {
		var w, h int
		fmt.Sscanf(size, "%dx%d", &w, &h)
		if err := SaveSurfacePNG(surf, png, w, h); err != nil {
			fmt.Fprintln(os.Stderr, "png:", err)
			return 1
		}
	}
	if runErr != nil {
		return 1
	}
	return 0
}
