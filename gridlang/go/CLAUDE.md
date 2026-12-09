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
`//` / `//=` (floor division, same as `divmod(a,b)[0]`; opFloorDiv / OpCode.FDIV), `sum`, `divmod`, `toBase`, `int(s, base)`, `ints`, `words`, `reach` (`search.go`; also the `search` namespace with `walk`/`best` (generic accumulator search with step/stop callbacks) and `path`/`dijkstra`, and `grid.reach/path/dijkstra`; `math` and `search` are protected from assignment via `Interp.protected` / `opStoreGuard`) (`extras.go` / `numericBuiltins` in `js/runtime.js`), `any/all/zip`, `grid.n4/n8/points`, `count(str, sub)`, `min/max(array|set)`, negative indexes, slices `a[x:y]` (parser sugar for `.slice`), `x not in y`, `Set.add` returns a bool. Implemented in both ports; goldens `tests/conformance/361-364`, plus `extras_test.go`.

## Equality / indexing (both ports; goldens 415-419)
Arrays compare by contents: `==`/`!=` element-wise recursive (`equalValues`/`equalArrays`; JS `equalValues`), `< <= > >=` lexicographic (`cmpArrays`; JS `compareValues` in runtime.js, used by the VM LT/LTE/GT/GTE ops), `in`/`indexOf`/`count` follow. Cycles hit a depth guard (64).
`g[p]`/`g[p] = v` on a Grid with a Point = `get`/`set`; `c[k]` on a Counter = `get` (read-only). `input_grid("digit")` = one int per char; `"int"/"float"` rows without comma/space throw instead of parsing a row as one number.

## Bitwise / literals / Grid (both ports; goldens 420-425)
`bitops.go` / runtime.js `bitop`: `& | ^ ~ << >>` on integers, big-int two's complement; number in -> number out while safe, else BigInt. Python precedence: parser levels `bitOr > bitXor > bitAnd > shift > additive`, all tighter than comparison (Go `Parser.bitOr`..`shift`, JS `binaryLevel`). Lexer: `0x`/`0b` literals, `;` is dropped like a newline. **`tokNames` in lexer.go must match the Tok enum order.** JS opcodes BAND..BNOT = 200-205. `hash.md5(s)` = extras.go / runtime.js `md5` (pure JS, works in the browser).
`input_grid()` returns a `*Grid` (empty input -> empty array); Grid is array-like for reads (`g[y]` row, `g.len()`, iteration = rows, print/str = nested rows); `g.map(fn(cell, p))`, `g.copy()`, `Grid(grid)` copies.

## `??`, `??=`, `?.`
Tokens COALESCE/COALESCE_ASSIGN/QDOT (Go enum + `tokNames`, JS TokenType); `??` shares the Elvis level in the parser. New op `opJumpIfNotNullK` / JS `JUMP_IF_NOT_NULL` (113): keeps TOS and jumps if it is not null/undefined, else pops. `a ?? b` = `L; JNNK end; R`. `?.` builds `OptChain{Obj, Tail}` where Tail is the rest of the postfix chain over a `ChainHole` (value already on the stack), so one nullish check skips the whole chain; nullish result is `null`. `?.5` after `?` stays a ternary (digit lookahead). `x ??= v` desugars to `x = x ?? v`. Golden 431.

## Lazy iterators (golden 432)
`a.permutations(r)` / `a.combinations(k)` / `a.product(b, ..)` (`a.product(n)` = repeat; `prodGen`/`newProdIter`) return a single-use `*Iter` (Go `iter.go`, `next func() (Value, bool)`; JS `IterObject` in runtime.js over generators `permGen`/`combGen`). For loops: Go `iter.kind 4` in `opForIter` (syncs `in.stack` because `map`/`filter` call user code), JS `type: 'iter'` in GET_ITER/FOR_ITER. Builders: `permutations combinations product windows chunks enumerate cycle` (methods) and global `iterate(seed, f)`; `toIter(v)` makes any iterable lazy. Members (own, lazy): `map filter take skip takeWhile skipWhile enumerate windows chunks zip chain` + consumers `first last find contains any all count sum min max reduce forEach toArray`; any other name in `Interp.methods` (sorted, join, ...) drains to an array first. `seqValues`/`minMax`/`Set()` drain an Iter (JS: `seqOf`, `numericMinMax`, `SetObject`).

## f-string paths (golden 434-438)
`{...}` bodies are validated by `parseFPath` (Go lexer.go) / `Lexer.parseFPath` (JS) into segments `name`, `.field`, `[i]`/`[-1]`/`[name]`, `()`; anything else (operators, args, `:fmt`, missing `}`) is a SyntaxError at the `{`. Go compiles them in `compiler.fpath` (`.field` = lenient `opFProp`; a field followed by `()` = `opGetMember` + `opCall 0`; `[x]` = `opIndex`), JS in the `'var'` case of bytecode.js.

## Statement boundaries
The lexers drop newlines but record `Token.NL` / `token.nl` ("newline or `;` right before, at statement level": bracket stack empty or top is `{`). The parser's postfix loop (`(` call, `[` index) and the additive level (binary `-`) refuse to continue across it (golden 429). Leading `.`, `+`, `and`/`or`, `?` still continue.

## Method API (both ports; JS mirrors it in vm.js `METHOD_NAMES` + `boundMethod`)
Receiver-first builtins are no longer globals: they live in `Interp.methods` (names listed in `methodNames`, builtins.go) and are reached
as `x.name(...)` on strings, arrays, numbers, BigInts, Maps (a real key of that name wins) and collections (`Interp.ufcs`; own members first for collections).
Methods: `len keys values count merge diff intersect union substr substring slice split join upper lower trim replace startsWith endsWith contains
indexOf charAt charCode repeat reversed sorted sum any all words ints abs pow sqrt floor ceil round sin cos tan sign clamp lerp toBase divmod mod gcd lcm digits`.
Still global: `print debug assert range min max bigint int float str bool fromCharCode`, constructors, I/O, drawing/3D/animation, time, `reach`, `zip`, `math`, `search`.
Editor hints (js/ui.js help, js/ace-init.js, js/gridlang-ace-mode.js) list the method names too. Naming: camelCase methods; `-ed` (`sorted`, `reversed`) return a copy, the bare verb mutates in place and returns null (`push`, `sort`, `reverse`, `insert`, `clear`).
`pop`/`removeAt` return the removed element, `remove(v)` (array) / `m.remove(k)` / `set.remove(v)` return whether something was removed.
Adding a method: register with `d("name", ...)` in builtins.go/extras.go and add the name to `methodNames`.
`sort()`/`sorted()` without a comparator use a natural order (Go `defaultCmp`, JS `defaultCompare`): numbers numerically, arrays/Points element-wise, else string value (golden 428).

## Known differences from JS
- Strings index/measure by code point, not UTF-16 unit. Regex is Go RE2 (no lookahead/backrefs); `(?<name>)` works.
- `animate()` runs after the script finishes (60 fps, real time) — same observable behaviour as rAF in the browser.
- Added: `save_animation_gif` writes a real GIF; `Map` printing/`str()` follow JS (`str(map)` = `[object Map]`).
- Localized sort (`arr.sort()` default) approximates `localeCompare`.

## Conventions
Tiny tool, no frameworks, stdlib-first (only dep: mygo). Keep behaviour identical to the JS VM unless noted above;
when changing semantics, add a golden case in `../tests/conformance` (generate `.out` with the JS CLI) and run both suites.
