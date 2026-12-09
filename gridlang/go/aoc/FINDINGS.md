# GridLang stress-test findings (AoC past puzzles, grid/maze/search set)

29 puzzles / 58 parts ported (2016-2024); every answer cross-checked against an independent Python reference
and between the Go and JS ports (`aoc/check`; timings in BENCH.md). This file lists what is still OPEN; everything
found so far that is fixed is summarised at the bottom (goldens 415-429).

## Open
- Missing helpers: permutations/combinations; cube-folding helper (2022/d22 p2 hardcodes the wrap table).
- f-string `{}` takes plain names only: `f"{p[0]}"` fails (deferred: needs design).
- Performance (BENCH.md, total Go 66 s / JS 140 s, JS ~2x slower on average, up to 3.4x on 2019/d18 p2):
  array-state hashing dominates `reach`/`dijkstra`/`path` (2018/d22 p2: ~22 s with `[x,y,tool]` states vs ~9 s with
  int-encoded states, Python heapq ~3 s); 2023/d16 p2 (440 BFS runs) 7 s; 2021/d23 p2 4.7 s; 2022/d24 p2 4.5 s; interpreted hot
  loops (2018/d06 p2 7.3 s, 2024/d20 p2 ~2 s for ~8M iterations). Builtin `g.dijkstra` on a 500x500 grid (2021/d15 p2) shows almost
  no Go advantage (1.0 s vs 1.5 s).

## Fixed (both ports)
- `??`, `??=` and optional chaining `?.` (`a?.b`, `a?.f()`, `a?.[i]`, whole chain short-circuits) (golden 431).
- Multi-assignment: `[a, b] = arr` and `a, b = 2, 3` / `a, b = b, a` (golden 430); constructors are capitalised (`Set()`), lowercase `set()` is intentionally not one.
- Silent wrong results: `input_grid("int")` on digit rows is now an error (use `"digit"`); `g[p]` / `g[p] = v`; `c[k]`; array `==`/`!=`
  element-wise and `<`/`>` lexicographic; `sort()`/`sorted()` without a comparator order naturally (numbers numerically, arrays/Points element-wise).
- New language/library: bitwise `& | ^ ~ << >>` + compound forms, `0x`/`0b` literals, `;` separator, `hash.md5()` (2016/d17 p2: 38 s -> 0.3 s Go),
  `input_grid()` returns a Grid, `g.map` / `g.copy()` / `Grid(g)`, `input_grid("digit")`, `m.get(k, default)`, `m.set(k, default)` (setdefault),
  `arr.get`, `padStart`/`padEnd`, `arr.popFront()`, `null.len()` = 0, global `abs()` (plus `x.abs()`).
- Parser: a newline before `(`, `[` or binary `-` at statement level now ends the statement instead of continuing the previous expression
  (`print(x)` newline `[1, 2].forEach(...)` used to be a syntax error); leading `.`, `+`, `and`/`or` and anything inside brackets still continue.
- JS bugs: `arr.max()`/`min()` no longer overflow the stack on large arrays; array callbacks (`map`, `filter`, ...) receive only the element,
  so `arr.map(int)` matches Go; `[].pop()` on empty is null in Go too (was undefined).
