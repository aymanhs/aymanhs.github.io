# gridlang-go

Go port of GridLang (original JS lives one level up in `../js`: bytecode compiler + VM `../js/bytecode.js`/`../js/vm.js`,
shared runtime `../js/runtime.js`, CLI `../js/gridlang-cli.js`). One binary, headless by default, optional native 2D/3D window via MyGo (`github.com/egoist/mygo`,
purego, no cgo). Build: `CGO_ENABLED=0 go build -o gridlang .` Test: `go test ./...`.

## Layout
- `lexer.go`, `parser.go` — tokens/AST. Newlines are dropped by the lexer (grammar is newline-insensitive). `GridLangError` lives in lexer.go.
- `compile.go` — AST → bytecode (`Proto` per function; ops listed at the top). Scoping matches the JS VM: one scope per call, loops/blocks don't scope; assigning a name that exists in an enclosing scope updates it, else defines a local. Names resolve statically where exact (param/local slot, global table) and dynamically (`opLoadName/opStoreName`) for shadow-or-update cases.
- `vm.go` — stack VM (`Interp.run`): explicit frame stack, `Scope{vals,proto,parent}` per call, global table `gtab` indexed by interned name id. Builtins re-enter via `Interp.call` → nested `run`; ops that can re-enter must sync `in.stack` and re-fetch `fr` (frames may be reallocated).
- VM perf notes: numbers are unboxed on the stack/locals/globals (`slot{v,f}`, `numTag`); `for x in range(...)` uses `opRangeIter` (no array); scopes of closure-free functions are recycled (`Proto.hasClosures`); `GOGC` is 400 (set in `NewInterp`).
- `interp.go` — `Interp` state, `Run`/`call`, name interning, plus the semantics shared by the VM (`indexGet/Set`, `memberGet/Set`, `binSlow`, UFCS). Errors are Go panics of `*GridLangError`, recovered in `Interp.Run`; plain errors (`throwf`) get location from `in.lastLine/lastCol`.
- `value.go` — `Value = any`: nil=null, `Undef`=undefined, bool, float64, `*big.Int` (BigInt), string, `*Array`, `*Map`, `*Point`, `*Set/Counter/Stack/Queue/Deque/PQ`, `*Regex`, `*Grid`, `*Func`, `*Builtin`. JS coercion (`jsString`, `toNum`, `arith`, `cmpValues`, `equalValues`, `numStr`) mimics JS exactly.
- `collections.go` — ordered `Map` (JS PointMap semantics: Points by value, integer floats and BigInts share keys; arrays by contents via `arrayKey`, key snapshotted per entry in `mapEntry.key`), collection types.
- `builtins.go`, `mathlib.go`, `strutil.go` (string/array methods), `regex.go`, `grid.go`, `anim.go` (animate/record/GIF).
- `surface.go` + `surface2d.go`, `surface3d.go`, `render3d.go`, `color.go` — goroutine-safe `Surface` shared by interpreter (writer) and display (reader); software 2D canvas and z-buffer voxel renderer. `Version()` bumps on visible change; 3D mutations inside begin/end batch bump once.
- `ui.go` (MyGo window: `RunUI`), `png.go` (`SaveSurfacePNG`), `main.go` (CLI flags: `--ui --png --size --input --debug`).

## Conformance
`../tests/conformance/N.grid|.in|.out|.<name>.txt` are golden cases shared with the JS port (`node ../js/conformance.js`): every script from the JS `test.js` suite
was run through the JS implementation; `.out` is its output (+ `ERROR` if it threw). `conformance_test.go` replays them.
Regenerate/extend by instrumenting JS `evaluate()`/`runProgramWithEngine()` to record snippets, appending `print("@name", name)`
for each top-level assignment, and diffing Node vs Go output. Skipped: nondeterministic/drawing/animation scripts.

## Shared additions
`//` / `//=` (floor division, same as `divmod(a,b)[0]`; opFloorDiv / OpCode.FDIV), `sum`, `divmod`, `to_base`, `int(s, base)`, `ints`, `words`, `reach` (`search.go`; also the `search` namespace with `walk`/`best` (generic accumulator search with step/stop callbacks) and `path`/`dijkstra`, and `grid.reach/path/dijkstra`; `math` and `search` are protected from assignment via `Interp.protected` / `opStoreGuard`) (`extras.go` / `numericBuiltins` in `js/runtime.js`), `any/all/zip`, `grid.n4/n8/points`, `count(str, sub)`, `min/max(array|set)`, negative indexes, slices `a[x:y]` (parser sugar for `.slice`), `x not in y`, `Set.add` returns a bool. Implemented in both ports; goldens `tests/conformance/361-364`, plus `extras_test.go`.

## Known differences from JS
- Strings index/measure by code point, not UTF-16 unit. Regex is Go RE2 (no lookahead/backrefs); `(?<name>)` works.
- `animate()` runs after the script finishes (60 fps, real time) — same observable behaviour as rAF in the browser.
- Added: `save_animation_gif` writes a real GIF; `Map` printing/`str()` follow JS (`str(map)` = `[object Map]`).
- Localized sort (`arr.sort()` default) approximates `localeCompare`.

## Conventions
Tiny tool, no frameworks, stdlib-first (only dep: mygo). Keep behaviour identical to the JS VM unless noted above;
when changing semantics, add a golden case in `../tests/conformance` (generate `.out` with the JS CLI) and run both suites.
