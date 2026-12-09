# GridLang TODO

GridLang is a tiny scripting language with two ports that must behave identically: JS (`js/`, bytecode compiler + VM,
runs in the browser and the Node CLI) and Go (`go/`, bytecode compiler + VM, headless CLI with an optional window).
Shared golden tests live in `tests/conformance`. The AoC stress-test set (29 puzzles / 58 parts, 2016-2024) lives in
`go/aoc`; every answer is cross-checked against an independent Python reference and between the two ports with
`go/aoc/check`. Timings are in `go/aoc/BENCH.md`.

## Next in line

- Coroutines / light threads (design first, no `yield`): something like `spawn f(x)` plus channels or a join/await value,
  cooperative and deterministic, in both ports. Open questions: syntax and the join/communication primitive;
  scheduling points (blocking calls only, or also explicit yield-like `wait`/`sleep`); how it fits the VMs (Go: the
  frame stack in `Interp.run` is per call, so a task needs its own stack and frames; JS: same, `execute` is
  recursive for calls today); interaction with `animate`, `input_*` and the iterator type; goldens must stay
  deterministic.
- Go/JS parity for unknown members: `arr.nope`, `p.0` and `{arr.first}` in an f-string are `undefined`/`null` in Go
  but a runtime error in JS. Pick one (leaning error) and add a golden.
- Unify `undefined` and `null`. Pick one (leaning `null`). Missing map keys already read as `null`, but array
  out-of-range reads, missing function args/returns, the `undefined` literal and destructuring defaults still
  produce `undefined`. Decide semantics, remove the keyword or alias it, update the goldens.
- Commit the pending stress-test work once signed off, in split commits: language features, AoC ports, docs and goldens.

## Ideas

- Performance (`go/aoc/BENCH.md`: total Go 66 s / JS 140 s, JS about 2x slower, up to 3.4x on 2019/d18 p2):
  - Array-state hashing dominates `reach`/`dijkstra`/`path`: 2018/d22 p2 takes about 22 s with `[x,y,tool]` states vs
    about 9 s with int-encoded states (Python heapq about 3 s). A cheaper hash for small number arrays would help.
  - Builtin `g.dijkstra` on a 500x500 grid (2021/d15 p2) shows almost no Go advantage (1.0 s vs 1.5 s).
  - Interpreted hot loops: 2018/d06 p2 7.3 s, 2024/d20 p2 about 2 s for about 8M iterations; 2023/d16 p2 (440 BFS runs) 7 s.
  - Typed `[]float64` backing for all-number arrays in Go (see Deferred: full unboxing).
- A shared-opcode disassembler to diff the Go and JS bytecode.
- `combinations_with_replacement`, and further iterator builders as puzzles ask for them.
- Destructuring into non-name targets: `[a[0], b] = ...` is a syntax error today (names only).

## Deferred

- f-string expressions, call arguments and format specs (`{a + 1}`, `{x.pad(3)}`, `{x:5}`): needs a real expression
  parser inside strings. The path form (`{p.x}`, `{xs[-1]}`, `{s.upper()}`) covers most uses and everything else is
  an early SyntaxError, so revisit only if computing the value first becomes a real nuisance.
- Full unboxing in the Go port. The VM stack/locals/globals already hold numbers unboxed (`slot{v,f}`), but arrays,
  maps and builtin args still box floats (`Value = any`). A tagged `Value` would touch about 4k lines and mainly helps
  numeric array code (sieve, DP tables). A small-integer box cache (0..65535) already removed much of the cost.

## Decided against

- A cube-folding helper (2022/d22 p2 hardcodes the wrap table): single puzzle, a geometry algorithm rather than
  a language feature. A generic folder would fit as an example script if ever wanted.
- `yield` / user-defined generators: lazy sequences come from builtin iterator builders instead (coroutines are a separate item under Next in line).
- Lazy `map`/`filter`/`range` on plain arrays: existing code indexes and prints their results. Use the iterator
  builders (`windows`, `enumerate`, `iterate`, `permutations`, ...) when laziness matters.
- A lowercase `set()` constructor: constructors are capitalised (`Set()`, `Counter()`, `Grid()`).
- Arbitrary expressions in f-strings via a second parser, see Deferred for the compromise that shipped.

## Completed

### AoC stress test (2026-12-08 / 12-09), goldens 415-438
- Silent wrong results: `input_grid("int")` on digit rows is an error (use `"digit"`); `g[p]` / `g[p] = v`; `c[k]`;
  array `==`/`!=` element-wise and `<`/`>` lexicographic; `sort()`/`sorted()` without a comparator order naturally
  (numbers numerically, arrays/Points element-wise).
- Operators and syntax: bitwise `& | ^ ~ << >>` + compound forms, `0x`/`0b` literals, `;` separator, `??` / `??=`,
  optional chaining `?.` (`a?.b`, `a?.f()`, `a?.[i]`, the whole chain short-circuits), multi-assignment
  `[a, b] = arr`, `a, b = 2, 3`, `a, b = b, a`.
- Statement boundaries: a newline before `(`, `[` or binary `-` at statement level ends the statement instead of
  continuing the previous expression; leading `.`, `+`, `and`/`or` and anything inside brackets still continue.
- f-strings: `{}` takes a path (`.field`, `.0`, `[i]`, `[-1]`, `[name]`, `()`); anything else is an early SyntaxError
  instead of a silent `undefined`.
- Library: `hash.md5()` (2016/d17 p2: 38 s -> 0.3 s in Go), `input_grid()` returns a Grid, `g.map` / `g.copy()` /
  `Grid(g)`, `input_grid("digit")`, `m.get(k, default)`, `m.set(k, default)` (setdefault), `arr.get`,
  `padStart`/`padEnd`, `arr.popFront()`, `null.len()` = 0, global `abs()` (plus `x.abs()`).
- Lazy iterators: `a.permutations(r)`, `a.combinations(k)`, `a.product(b, ...)`, `windows`, `chunks`, `enumerate`,
  `cycle`, `iterate(seed, f)`, with `map`/`filter`/`take`/`skip`/`takeWhile`/`skipWhile`/`zip`/`chain`/`reduce`/`find`/
  `first`/`last`/`any`/`all`/`count`/`sum`/`min`/`max`/`toArray`; `min/max/sum(it)` and `Set(it)` accept them.
- JS bugs: `arr.max()`/`min()` no longer overflow the stack on large arrays; array callbacks receive only the element,
  so `arr.map(int)` matches Go; `[].pop()` on empty is null in Go too (was undefined).

### Earlier
- URL code, basic regex, template strings, `elif` alias for `elsif`, string and array methods, lambdas,
  `for i, v in array` / `for k, v in map`, higher-order array methods, `animate` stop option, save animation.
- Go bytecode VM (`go/compile.go`, `go/vm.go`; tree-walker removed), with unboxed numbers on the VM stack, a range
  iterator, scope recycling and `GOGC=400`. Before/after numbers in `bench/results/`.

## Build and test

- JS: `node js/conformance.js` (shared goldens) and, from `js/`, `node test.js`.
- Go: `go test -count=1 ./...` in `go/`; build with `CGO_ENABLED=0 go build -o gridlang .`.
- AoC set: `go/aoc/check [-y YEAR] [-w] DAY...` (OK / DIFF / FAIL / NOANS / WRONG). Puzzle text, inputs and answers are
  git-ignored (not ours to redistribute).
- A change to semantics needs a golden in `tests/conformance` (generate `.out` with the JS CLI), a version bump in
  `js/version.js`, and docs in `README.md` and `go/CLAUDE.md`.
