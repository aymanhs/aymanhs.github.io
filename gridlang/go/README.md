# gridlang-go

Go port of GridLang: one static binary, headless by default, optional native 2D/3D window (MyGo, no cgo).

    go build -o gridlang .
    ./gridlang script.grid [input.txt]          # headless, prints to stdout
    ./gridlang --ui script.grid                 # native window for 2D / 3D output
    ./gridlang --png out.png script.grid        # headless render of final 2D/3D frame
    ./gridlang --input name=file.txt script.grid  # named inputs for input_lines("name")

Windows exe from WSL: `go tool mygo build -platform windows/amd64`.

Layout: lexer/parser/interp/builtins/collections (language), surface*.go + render3d.go (software 2D canvas and
voxel renderer, no deps), ui.go (MyGo window), png.go. `go test ./...` runs golden tests generated from the
original JS interpreter (`../tests/conformance`, shared with the JS port).

3D controls (`--ui`): drag = orbit, shift/right-drag = pan, wheel = zoom, double-click = refit.
Extras over the JS CLI: `save_animation_gif()` writes real GIFs; `animate()` runs at 60 fps after the script ends.
Known differences: strings index by code point (not UTF-16 unit); regex is Go RE2 (no lookahead/backrefs).
