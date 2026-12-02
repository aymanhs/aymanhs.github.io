# gridlang-go

Go port of GridLang (original JS lives one level up in `../js`: bytecode compiler + VM `../js/bytecode.js`/`../js/vm.js`,
shared runtime `../js/runtime.js`, CLI `../js/gridlang-cli.js`). One binary, headless by default, optional native 2D/3D window via MyGo (`github.com/egoist/mygo`,
purego, no cgo). Build: `CGO_ENABLED=0 go build -o gridlang .` Test: `go test ./...`.

## Layout
- `lexer.go`, `parser.go` — tokens/AST. Newlines are dropped by the lexer (grammar is newline-insensitive). `GridLangError` lives in lexer.go.
- `interp.go` — `Env`, `exec` (statements, returns ctrl: break/continue/return) and `eval` (expressions). Errors are Go panics of `*GridLangError`, recovered in `Interp.Run`; plain errors (`throwf`) get location from `in.lastLine/lastCol`.
- `value.go` — `Value = any`: nil=null, `Undef`=undefined, bool, float64, `*big.Int` (BigInt), string, `*Array`, `*Map`, `*Point`, `*Set/Counter/Stack/Queue/Deque/PQ`, `*Regex`, `*Grid`, `*Func`, `*Builtin`. JS coercion (`jsString`, `toNum`, `arith`, `cmpValues`, `equalValues`, `numStr`) mimics JS exactly.
- `collections.go` — ordered `Map` (JS PointMap semantics: Points by value, integer floats and BigInts share keys), collection types.
- `builtins.go`, `mathlib.go`, `strutil.go` (string/array methods), `regex.go`, `grid.go`, `anim.go` (animate/record/GIF).
- `surface.go` + `surface2d.go`, `surface3d.go`, `render3d.go`, `color.go` — goroutine-safe `Surface` shared by interpreter (writer) and display (reader); software 2D canvas and z-buffer voxel renderer. `Version()` bumps on visible change; 3D mutations inside begin/end batch bump once.
- `ui.go` (MyGo window: `RunUI`), `png.go` (`SaveSurfacePNG`), `main.go` (CLI flags: `--ui --png --size --input --debug`).

## Conformance
`../tests/conformance/N.grid|.in|.out|.<name>.txt` are golden cases shared with the JS port (`node ../js/conformance.js`): every script from the JS `test.js` suite
was run through the JS implementation; `.out` is its output (+ `ERROR` if it threw). `conformance_test.go` replays them.
Regenerate/extend by instrumenting JS `evaluate()`/`runProgramWithEngine()` to record snippets, appending `print("@name", name)`
for each top-level assignment, and diffing Node vs Go output. Skipped: nondeterministic/drawing/animation scripts.

## Known differences from JS
- The JS VM also defines undocumented globals the Go port lacks: `insert`, `removeAt`, `clear`, `count`, `substring`, `startsWith`, `endsWith`, `indexOf` (listed in `VM_ONLY_GLOBALS` in `../js/test.js`).
- Strings index/measure by code point, not UTF-16 unit. Regex is Go RE2 (no lookahead/backrefs); `(?<name>)` works.
- `animate()` runs after the script finishes (60 fps, real time) — same observable behaviour as rAF in the browser.
- Added: `save_animation_gif` writes a real GIF; `Map` printing/`str()` follow JS (`str(map)` = `[object Map]`).
- Localized sort (`arr.sort()` default) approximates `localeCompare`.

## Conventions
Tiny tool, no frameworks, stdlib-first (only dep: mygo). Keep behaviour identical to the JS VM unless noted above;
when changing semantics, add a golden case in `../tests/conformance` (generate `.out` with the JS CLI) and run both suites.
