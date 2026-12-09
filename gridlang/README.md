# GridLang 🎨

A fast scripting language with built-in 2D grid and 3D voxel rendering capabilities. Features Go-like syntax, real-time animations, and a modern IDE experience.

## Features

✅ **Go-like syntax** - Clean with `func` and braces  
✅ **Arithmetic operations** - `+`, `-`, `*`, `/`, `//` (floor division), `%`, `**`  
✅ **Exact integers** - BigInt literals, arithmetic, and Advent of Code math helpers<br>
✅ **Compound assignments** - `+=`, `-=`, `*=`, `/=`, `%=`  
✅ **Multiple assignment** - Destructuring: `a, b, c = [1, 2, 3]`  
✅ **Arrays** - Including multi-dimensional: `[[1,2], [3,4]]`  
✅ **Maps/Objects** - JS-style: `{x: 10, y: 20}` with dot notation  
✅ **Collections** - Set, counter, stack, queue, deque, and priority queue<br>
✅ **Grid object** - For 2D grids with visualization and pathfinding helpers  
✅ **Point coordinates** - Immutable value-based keys for maps and sets<br>
✅ **Template strings** - Python f-strings: `f"Hello {name}!"`  
✅ **Functions** - With recursion support  
✅ **Control flow** - `if/elsif/else`, `for`, `while`  
✅ **2D Grid drawing** - Built-in canvas API  
✅ **3D Voxel rendering** - Three.js powered with batching  
✅ **Animation system** - 60 FPS animations with automatic optimization  
✅ **IDE features** - Syntax highlighting, autocomplete (Ctrl+Space), help (F1), line numbers  
✅ **Input system** - Multi-input support for Advent of Code problems  

## Quick Start

GridLang is a small scripting language for experimenting with data, drawing 2D
grids, and building 3D voxel scenes. This guide is a quick refresher; the
[language reference](#language-reference) below has more details.

### Run a program

**In the browser:** from the repository root, start a local server:

```bash
python3 -m http.server 8000
```

Open <http://localhost:8000/gridlang/>, paste a sample into the
editor, and press the **Run** button (or Ctrl+Enter). Output appears in the
console; drawing programs also show a canvas. The examples dropdown, F1 help,
and Ctrl+Space autocomplete are handy when exploring.

**From the terminal:** with Node.js installed, save a non-graphics sample as
`hello.grid` and run it from the repository root:

```bash
node gridlang/gridlang-cli.js hello.grid
```

The CLI is for console programs, not browser graphics or animation. See the
[CLI guide](CLI-README.md) for file I/O and other CLI features.

### Syntax at a glance

```go
# Comments start with #. Variables need no declaration.
name = "Ada"
numbers = [2, 4, 6]
person = {name: name, active: true}

func double(n) {
    return n * 2
}

total = 0
for n in numbers {
    total += double(n)
}

if total > 20 {
    print(f"{person.name}: {total}")  # Ada: 24
} else {
    print("Small total")
}
```

- Blocks use `{ }`; use `if` / `elsif` / `else`, `for` / `while`,
  `break`, and `continue`.
- `range(4)` gives 0 through 3; `for i, value in array` also gives the index.
  Arrays are zero-indexed; maps support `person.name` and `person["name"]`.
- Arithmetic includes `+ - * / % **`; comparisons include `== != < <= > >=`.
  Use `and`, `or`, `not`, and `in` for logic and membership.
- Bitwise operators work on integers (arbitrary precision, two's complement, like Python):
  `a & b`, `a | b`, `a ^ b`, `~a`, `a << n`, `a >> n` (arithmetic), plus `&= |= ^= <<= >>=`.
  Precedence is Python's: `+ -` bind tighter than shifts, then `&`, `^`, `|`, then comparisons,
  so `x & 1 == 0` means `(x & 1) == 0`. Results that leave the safe-integer range become BigInts.
  Hex and binary literals: `0xff`, `0b1010` (add `L` for a BigInt). `hash.md5(str)` returns the hex digest.
- `;` separates statements on one line, exactly like a newline: `a = 1; b = 2`.
  A newline before `(`, `[` or a binary `-` starts a new statement (outside brackets), so `print(x)` followed by
  `[1, 2].forEach(...)` on the next line is two statements; a leading `.`, `+`, `and`, `or` continues the previous line.
- `m.get(k, default)` reads a map (or array) with a fallback; `m.set(k, default)` returns the value for `k`,
  storing `default` first if `k` is missing (so `groups.set(key, []).push(x)` works). `s.padStart(n, ch)` /
  `s.padEnd(n, ch)` pad strings; `a.popFront()` removes the first array element (null when empty);
  `null.len()` is 0; `abs(x)` and `x.abs()` both work. `hash.md5(str)` is in the `hash` namespace.
- `a.permutations(r=len)`, `a.combinations(k)` and `a.product(b, c, ...)` (cartesian product; `a.product(n)` = `a` repeated `n` times) (arrays or Sets) return a **lazy, single-use iterator** in
  `itertools` order: nothing is materialised, so `for p in range(10).permutations() { ... }` uses constant memory.
  Iterators work in `for` loops (also `for i, p in it`). More builders (arrays, Sets, strings and iterators all work as
  sources): `a.windows(n)` (sliding), `a.chunks(n)`, `a.enumerate()` (`[i, x]` pairs), `a.cycle()` (infinite),
  and the global `iterate(seed, f)` (`seed, f(seed), f(f(seed)), ...`, infinite).
  Lazy members: `.map(f)`, `.filter(f)`, `.take(n)`, `.skip(n)`, `.takeWhile(f)`, `.skipWhile(f)`, `.enumerate()`,
  `.windows(n)`, `.chunks(n)`, `.zip(other...)`, `.chain(other...)`. Consumers (stop early where possible): `.first()`, `.last()`,
  `.find(f)`, `.contains(x)`, `.any([f])`, `.all([f])`, `.count()`, `.sum()`, `.min()`, `.max()`, `.reduce(f, init)`,
  `.forEach(f)`, `.toArray()`. Any other array method (`sorted`, `join`, ...) works on the drained items, and
  `min/max/sum(it)`, `Set(it)` accept an iterator. `best = routes.permutations().map(func(p) { return cost(p) }).min()`;
  `iterate(1, func(x) { return x * 2 }).takeWhile(func(x) { return x < 100 }).toArray()`.
- `condition ? yes : no` chooses a value; `value ?: fallback` uses the
  fallback when the value is falsey (including zero, false, null or undefined).
- F-strings use `f"Hello {name}"`: a `{}` holds a name followed by `.field`, `.0`, `[i]`, `[-1]`, `[name]`
  or a zero-argument call `()` (`{p.x}`, `{arr[-1]}`, `{m.list[2]}`, `{s.upper()}`, `{xs.len()}`), not arbitrary
  expressions or arguments. Anything else is a syntax error at the `{`; compute it first, then interpolate its variable.
- Missing keys in ordinary maps return `undefined`; `null` is an explicit
  empty value. Use `"key" in map` to check existence without creating a key,
  even on a [map with a default](#maps-with-defaults).
- Maps retain insertion order when iterated; they are not automatically sorted.
  See [Maps](#maps-objects) for details.

### Exact integers and math

Ordinary numbers use floating-point arithmetic. Add `L` to an integer literal
for an exact BigInt, or parse a decimal input string with `bigint`:

```go
large = 9007199254740993L
print(large + 2)                   # 9007199254740995
print(bigint("12345678901234567890"))
values = input_lines(bigint)      # parse each nonempty input line exactly
print(math.gcd(84, 30))           # 6
print(math.modPow(2L, 100, 13))  # 3
print(math.choose(100L, 3))       # 161700
```

`+`, `-`, `*`, `/`, `//`, `%`, `**`, and the compound assignments `+=`, `-=`,
`*=`, `/=`, `//=`, `%=` work with BigInts. A mixed operand must be a safe whole number (at most
`9007199254740991` in magnitude); it is promoted to BigInt. Fractional and
unsafe mixed operands raise an error. BigInt division truncates toward zero,
remainder has the dividend's sign, and division by zero or a negative BigInt
exponent raises an error. BigInt operations stay exact and return a BigInt;
ordinary-number-only arithmetic is unchanged.

`bigint(value)` accepts a decimal integer string, a safe integer number, or a
BigInt. `str` and printing show the digits without an `L`. `int(bigint)` works
only within the safe integer range; `float(bigint)` explicitly converts to a
number and may lose precision. `abs`, `pow`, `min`, `max`, and `range` support
BigInts; other existing numeric functions still operate on ordinary numbers.
`0L` is falsey. Comparisons work across numeric types, and equal integers
such as `1` and `1L` are the same map key, set element, or array member.
The first representation inserted as a map key is retained when it is updated.

The `math` object provides exact integer helpers:

| Method | Result |
| --- | --- |
| `math.gcd(a, b)`, `math.lcm(a, b)` | Non-negative greatest common divisor or least common multiple; both accept negative inputs. |
| `math.modPow(base, exponent, modulus)` | Non-negative modular power; exponent must be non-negative and modulus positive. |
| `math.modInverse(value, modulus)` | Non-negative modular inverse; modulus must exceed 1 and the arguments must be coprime. |
| `math.isPrime(n)` | Exact primality test. |
| `math.primes(limit)` | Array of primes up to and including `limit`. |
| `math.isqrt(n)` | Floor of the square root of non-negative `n`. |
| `math.factorial(n)` | Factorial of non-negative `n`. |
| `math.choose(n, k)` | Combinations; requires `0 <= k <= n`. |

Helpers accept BigInts or safe integer numbers. Integer results are BigInts if
any input is a BigInt or the exact result exceeds the safe number range;
otherwise they are ordinary numbers. `primes` returns BigInts when its limit is
a BigInt. It cannot enumerate a limit above 4294967294, and large limits use
significant memory. `isPrime` uses a deterministic test through 64-bit values
and exact trial division above that range; very large primes can be slow.

### Sample: transform data

Arrays have methods such as `map`, `filter`, and `reduce`; functions can be
passed as values. Regex literals use `r"..."`.

```go
values = [1, 2, 3, 4, 5]
evens = values.filter(func(n) { return n % 2 == 0 })
squares = evens.map(func(n) { return n * n })
total = squares.reduce(func(sum, n) { return sum + n }, 0)
print(squares)  # [4, 16]
print(total)    # 20

numbers = r"\d+".find_all("items: 12, 34")
print(numbers)  # [12, 34]
```

### Sample: solve with a grid

`Grid` wraps a 2D array and uses `(x, y)` coordinates: x is the column, y is
the row. It offers bounds checks, searching, counting, visiting, and neighbors.
This sample also works in the CLI.

```go
grid = Grid([
    [".", "S", "#"],
    [".", ".", "#"],
    [".", ".", "."]
])

start = grid.find(func(value) { return value == "S" })
x, y = start
print(f"Start: ({x}, {y})")  # Start: (1, 0)
print("Walls:", grid.count("#"))  # Walls: 2

grid.neighbors(x, y, func(nx, ny, value) {
    print(nx, ny, value)
})
```

Neighbors are in bounds and orthogonal by default; set `grid.diags = true` to
include diagonals. In the browser, set `grid.colorMap` and `grid.cellSize`,
then call `grid.draw()` to visualize its values.

For rectangular grids, `grid.rows()` and `grid.columns()` return arrays of
copied rows or columns. `grid.transpose()`, `grid.rotateCW()`, and
`grid.rotateCCW()` return new grids, leaving the original unchanged:

`grid.map(func(cell, p) { ... })` returns a new grid of the results (`p` is the cell's Point and
may be omitted), `grid.copy()` (or `Grid(grid)`) is a deep copy, and `grid.len()` is the
number of rows. A grid is also array-like for reading: `grid[y]` is row `y`, `for row in grid`
iterates rows, and printing shows the nested rows. `input_grid()` returns a `Grid`.

```go
grid = Grid([[1, 2, 3], [4, 5, 6]])
print(grid.columns())         # [[1, 4], [2, 5], [3, 6]]
print(grid.transpose().rows())  # [[1, 4], [2, 5], [3, 6]]
print(grid.rotateCW().rows())   # [[4, 1], [5, 2], [6, 3]]
print(grid.rotateCCW().rows())  # [[3, 6], [2, 5], [1, 4]]
```

Rows and columns are copied; nested cell values are shared. Transformed grids
retain `diags`, `cellSize`, and a copy of `colorMap`. These helpers require
rectangular rows, and transforms require at least one column.

### Sample: count and rank values

```go
counts = Counter()
for word in ["apple", "pear", "apple", "plum", "pear", "apple"] {
    counts.add(word)
}
print(counts.get("apple"))    # 3; missing values return 0
print(counts["apple"])        # 3; indexing is the same as get (read-only)
print(counts.mostCommon(2))   # [[apple, 3], [pear, 2]]
print(counts.leastCommon(1))  # [[plum, 1]]
for pair in counts.entries() {
    print(pair[0], pair[1])  # value and count, highest count first
}
```

`counts.add(value, amount)` adds a positive integer amount (default 1) and
returns the new count. `mostCommon(n)` and `leastCommon(n)` return up to `n`
`[value, count]` pairs; omit `n` for all pairs. `entries()` returns all pairs
highest count first. Ties keep the order in which values were first added.
`n` must be a non-negative integer. `size()` counts distinct values;
`isEmpty()` and `clear()` are also available. Keys use value equality for
numbers, strings, booleans, null, points, and arrays (by contents); maps compare by identity.

`for value in counts` iterates the values in first-added order, and
`for value, count in counts` also supplies each count. Iteration does not
rank; use `mostCommon()` or `entries()` for that.

### Sample: track visited values

```go
visited = Set(["0,0"])
visited.add("1,0")
visited.add("1,0")  # duplicates are ignored
print("1,0" in visited)  # true
print(visited.remove("0,0"))  # true

other = Set(["1,0", "2,0"])
print(visited.union(other).values())      # [1,0, 2,0]
print(visited.intersect(other).values())  # [1,0]
```

`Set()` creates an empty set; `Set(array)` adds the array's values.
`add(value)` mutates the set and returns `true` if the value was new; `remove(value)` returns whether the value was
present. Use `has(value)` or `value in set` for membership, `values()` for a
new array, and `size()` or `set.len()` for its size. `isEmpty()` and `clear()`
are also available. `union`, `intersect`, and `diff` take another set and
return a new set without changing either input.

Sets use map-key equality: primitive values, `Point` coordinates and arrays
(recursively, by contents) compare by value; maps, sets and functions compare by
identity. See "Arrays as keys" below.
Sets retain insertion order; removing and re-adding a value puts it at the
end. Set algebra preserves the left set's order, with new union values
appended in the right set's order. `for value in set` iterates a snapshot in
that order; `for i, value in set` also supplies an index.

### Sample: coordinate keys

`Point(x, y)` or `Point(x, y, z)` creates an immutable coordinate with finite
numeric values. A missing z is zero: `Point(2, 3) == Point(2, 3, 0)`.
Two points with the same coordinates compare equal, even when created separately:

```go
visited = Set()
visited.add(Point(2, 3))
print(Point(2, 3) in visited)  # true

distance = Map([], 0)
distance[Point(2, 3)] = 7
print(distance[Point(2, 3)])  # 7
p = Point(2, 3)
print(p.x, p.y)               # 2 3
print(p.z)                    # 0
print(Point(2, 3, 4).z)       # 4
```

Point keys work in ordinary and default maps, sets, and counters. Coordinates
are read-only; create another `Point` to change them.

### Arrays as keys
Arrays compare by contents (recursively) when used as keys of maps, default
maps, sets and counters, and as `reach` states, so composite state needs no
string keys:

```go
seen = Set()
seen.add([x, y, "N"])           # (x, y, heading) state
[x, y, "N"] in seen             # true: a different array with equal contents
m = {}
m[[1, [2, 3]]] = "v"            # nested arrays work
print(m[[1, [2, 3]]])           # v
```

Elements follow scalar key rules: `1`, `1.0` and `1L` match, `"1"` and `1` do not,
`Point`s compare by coordinates, and maps/sets/functions inside an array compare
by identity. The key is snapshotted when the entry is created, so mutating the
array afterwards does not corrupt the collection: the entry stays reachable by
its original contents. A cyclic array cannot be a key (error).

Arrays also compare by contents everywhere else: `==` / `!=` are element-wise
(recursively, same element rules as keys), and `in`, `indexOf`, `count` and `remove`
use that equality. `<  <=  >  >=` order arrays lexicographically, element by element
with the scalar rules (numbers numerically, strings by code unit); a proper prefix is
smaller, so `[9, 2] < [11, 1]` and `[1, 2] < [1, 2, 0]` are true. Use this for tuple
ties (`[dist, y, x]`). Arrays compared with a non-array fall back to the old rules.

Points also provide distance and neighbor methods:

```go
p = Point(0, 0)
q = Point(3, 4)
print(p.manhattan(q))  # 7
print(p.distance(q))   # 5 (Euclidean distance)
print(p.inRect(Point(4, 5), Point(-1, -2)))  # true, corners in either order
print(p.neighbors4())  # [Point(0, -1), Point(-1, 0), Point(1, 0), Point(0, 1)]
print(p.neighbors8())  # also includes the four diagonal neighbors
```

`neighbors4()` returns up, left, right, and down; `neighbors8()` returns all
eight neighbors in row order, from top left to bottom right. Each neighbor is
a new Point one unit away on each relevant axis; on a 3D Point they stay in the
same z plane. These methods do not check grid bounds; use `grid.inBounds(point)`
when needed. Distance methods include z, treating a missing z as zero.

`point.inRect(corner1, corner2)` checks inclusive bounds, regardless of corner
order. With three 3D Points it checks all three axes as an inclusive box. All
three Points must have matching dimensions, even though 2D and 3D Points with
z zero compare equal.

A Point indexes a grid directly: `grid[p]` is `grid.get(p)` (null out of bounds) and
`grid[p] = v` is `grid.set(p, v)` (error out of bounds); `grid[p] += 1` works.
Grid methods accept Points: `grid.get(p)`, `grid.set(p, value)`,
`grid.inBounds(p)`, and `grid.neighbors(p, callback)`. The neighbor callback
still receives `(x, y, value)`. A Grid uses x/y and ignores z.

### Sample: stacks, queues, and priorities

```go
stack = Stack()
stack.push("first")
stack.push("second")
print(stack.pop())  # second: last in, first out

queue = Queue()
queue.push("first")
queue.push("second")
print(queue.pop())  # first: first in, first out

todo = PriorityQueue()
todo.push("later", 10)
todo.push("now", 1)
print(todo.pop())   # now: lowest numeric priority first
```

All three support `peek()`, `pop()`, `size()`, `isEmpty()`, and `clear()`.
`peek()` and `pop()` return `null` when empty; use `isEmpty()` to distinguish
an empty collection from one holding `null`. Priority must be a finite number or BigInt;
equal-priority items come out in insertion order. These collections reject
`undefined` values; use `null` instead. Queue operations are
amortized O(1); priority queue insertion and removal are O(log n).

`collection.len()` returns the same count as `size()` for sets, counters, stacks,
queues, deques, and priority queues.

Stacks, queues, deques, and priority queues also work in `for` loops: they
visit a non-destructive snapshot in the order `pop()` (or `popFront()`) would
return the items: a stack from the top down, a queue and a deque from the front,
and a priority queue lowest priority first. `for i, item in collection` also
supplies a 0-based index.

### Sample: deque

A deque (double-ended queue) lets you add and remove at either end:

```go
work = Deque()
work.pushBack("later")
work.pushFront("now")
print(work.peekFront())  # now
print(work.popFront())   # now
print(work.popBack())    # later
```

Use `pushFront(value)` / `pushBack(value)`, `popFront()` / `popBack()`, and
`peekFront()` / `peekBack()`. It also supports `size()`, `isEmpty()`, and
`clear()`. Peeking or popping an empty deque returns `null`; use `isEmpty()`
to distinguish an empty deque from one containing `null`. Like queues, deques
reject `undefined` values. End operations take amortized O(1) time.

`for item in deque` visits front to back; see the note above for iteration order and indexes.

### Sample: draw a checkerboard (browser)

`init_2d([rows, cols], cellSize)` creates a canvas; `set_cell` takes **row,
column**, unlike `Grid.get(x, y)`. Colors can be CSS color strings or values
from `rgb()` and `hsl()`.

```go
init_2d([8, 8], 30)
for row in range(8) {
    for col in range(8) {
        color = (row + col) % 2 == 0 ? "#4ec9b0" : "#ce9178"
        set_cell(row, col, color)
    }
}
```

For pixel-level drawing, try `set_pixel`, `draw_line`, `draw_circle`, and
`draw_rect`.

### Sample: animate a moving cell (browser)

`animate` calls a function with elapsed time in seconds. Return `false` to
stop, or call `stop_animation()`.

```go
init_2d([5, 10], 30)

func frame(t) {
    if t >= 5 { return false }
    clear_canvas()
    col = (t * 2).floor() % 10
    set_cell(2, col, "#4ec9b0")
}

animate(frame)
```

### Sample: build a 3D voxel tower (browser)

```go
init_3d(7, 10)
for y in range(5) {
    set_voxel(0, y, 0, hsl(y * 60, 80, 60))
}
```

Use `remove_voxel` and `clear_3d` to change the scene. For animation,
`animate(frame, {clear3d: true})` clears the scene before each frame; redraw
the voxels inside the callback.

### Sample: process input

In the browser, paste the following into the **Input** panel:

```text
10
20
30
```

Then run:

```go
total = 0
for line in input_lines() {
    total += int(line)
}
print(f"Total: {total}")  # Total: 60
```

`input_string()` returns the active input, `input_lines()` splits it into
non-empty lines, and `input_grid()` parses a character grid. Named inputs can
be added in the panel and read with e.g. `input_lines("test")`; numeric grids
can use `input_grid("int")`. In the CLI, the optional input-file argument is
read line by line with `input()` instead; use `read_file(path)` to read a
whole file. See [multi-input examples](examples/multi-input.md).

Optionally transform each non-empty line while reading:

```go
numbers = input_lines(int)
suffixes = input_lines(func(line) { return line.substr(5) })
namedNumbers = input_lines("test", int)
```

For named input, `input_lines(int, "test")` also works. The mapper receives
one line and its result is placed in the returned array; errors propagate.

## Language Reference

### Variables & Types
```go
x = 10
name = "GridLang"
flag = true
empty = null         # Explicit null value
notFound = undefined # Undefined value (returned for missing ordinary map keys)
```

**Special Values:**
- `null` - Explicit null/empty value (falsey)
- `undefined` - Returned when accessing non-existent ordinary map keys (falsey)
- Use `key in map` to check if a key exists (even if value is `null`)
- A key may itself hold `undefined`; checking its value does not prove absence.
  A map with a default also creates missing keys when read.

```go
# undefined vs null
m = {"a": 1, "b": null}

# Check key existence with 'in'
print("a" in m)  # true (key exists)
print("b" in m)  # true (key exists, even though value is null)
print("c" in m)  # false (key doesn't exist)

# undefined is returned for missing keys
print(m["a"])  # 1
print(m["b"])  # null
print(m["c"])  # undefined

# Check with undefined
if m["c"] == undefined {
    print("Key 'c' not found")
}

# Both undefined and null are falsey
if m["b"] {
    print("truthy")
} else {
    print("falsey - null is falsey")  # This prints
}

if m["c"] {
    print("truthy")
} else {
    print("falsey - undefined is falsey")  # This prints
}
```

### Arrays
```go
arr = [1, 2, 3, 4, 5]
matrix = [[1, 2], [3, 4]]
print(arr[0])
matrix[1][0] = 99
```

### Maps (Objects)
```go
# JS-style object syntax
person = {name: "John", age: 30}

# Access with dot notation or brackets
print(person.name)
print(person["age"])

# Assignment works both ways
person.age = 31
person["city"] = "NYC"
```

Maps preserve **insertion order**, not key or value sort order. Iterating with
`for key, value in map`, as well as `map.keys()` and `map.values()`, follows
that order. Updating an existing key leaves its position unchanged; a new key
is added at the end.

```go
scores = {pear: 2, apple: 4}
scores.pear = 3
scores.plum = 1
for fruit, score in scores {
    print(fruit, score)  # pear 3, then apple 4, then plum 1
}
```

Use `map.remove(key)` to delete a key. It returns `true` if the key existed,
even if its value was `null`, and `false` otherwise. A removed key reinserted
later goes to the end. `m.remove(key)` does the same (a real key named `remove` wins).
Indexing or reading a member of `null`, a number or a boolean is an error
(`Cannot index object`), unlike a missing map key, which reads as `null`.

Avoid adding or removing keys while iterating: the browser VM snapshots the
keys at the start of the loop.

#### Maps with defaults

`Map(pairs, default)` creates a map that stores a default when a missing key
is read. Use `[]` for `pairs` to start empty. Existing keys—including keys
whose value is `null` or `undefined`—are never replaced by the default.

```go
counts = Map([], 0)
print("apple" in counts)  # false: checking existence does not insert
counts["apple"] += 1     # read creates apple with 0, then increments
print(counts.apple)      # 1
print("apple" in counts) # true
```

For a fresh mutable value per key, pass a factory function. It receives the
missing key and runs once when that key is first read:

```go
groups = Map([], func(key) { return [] })
groups["fruit"].push("apple")
groups["fruit"].push("pear")
groups["vegetable"].push("carrot")
print(groups["fruit"])  # [apple, pear]
```

Bracket access, dot access, and f-string property access all create missing
entries. `key in map` only checks existence and never invokes the factory.
Removing a key and reading it again creates a new default. If a factory fails,
the error is propagated and the read does not insert the key (any changes
made by the factory itself remain). A non-function default
is reused as-is; for arrays or maps, use a factory to avoid sharing one
mutable value across keys. `Map()` and `Map(pairs)` without a default retain
ordinary missing-key behavior.

#### Sorting maps

`map.sorted()` returns a new array of `[key, value]` pairs, ordered by key. The
original map is unchanged. Pass a comparator to order the pairs differently:

```go
scores = {pear: 10, apple: 2, plum: 2}
print(scores.sorted())  # [[apple, 2], [pear, 10], [plum, 2]]

# Ascending numeric values: a and b are [key, value] pairs
byValue = scores.sorted(func(a, b) { return a[1] - b[1] })
print(byValue)  # [[apple, 2], [plum, 2], [pear, 10]]

# Make a new map when needed
ordered = Map(byValue)
print(ordered)  # {apple: 2, plum: 2, pear: 10}
```

By default, map keys must be all finite numbers or BigInts (numeric order),
or all strings (lexicographic order). For other keys or a custom order, pass a
comparator that returns a finite number or BigInt indicating the order. Equal entries
retain their original insertion order. The returned pairs are new arrays, but
their keys and values are shared references.

`Map(pairs)` accepts an array of exactly two-element `[key, value]` arrays;
`Map()` creates an empty map. Duplicate keys use the last value but keep their
first insertion position. Like `map.sorted()`, this makes a shallow copy.
`array.sorted(comparator)` also returns a new array; without a comparator, the
global function orders values naturally: numbers (and BigInts) numerically, arrays element by
element (so `[[2, 1], [10, 0]]` sorts by the first element as a number), Points by x then y then z,
and everything else (strings, booleans, mixed kinds) by string value, i.e. by code unit. NaN sorts last.
Pass a comparator for any other order.

### Template Strings (F-Strings)
```go
# Python-style f-strings with variable interpolation
# IMPORTANT: No space between f and quote, use {var} not ${var}
name = "Alice"
age = 30
print(f"Hello {name}, you are {age} years old!")
# Output: "Hello Alice, you are 30 years old!"

# Supports dot notation for nested access
person = {name: "Bob", score: 100}
print(f"Player: {person.name}, Score: {person.score}")

# Indexing and zero-argument calls
xs = [10, 20, 30]
print(f"{xs[0]} {xs[-1]} {xs.len()} {name.upper()}")
# ❌ f"{a + 1}", f"{x.pad(3)}", f"{x:5}"  -> SyntaxError (compute first, then interpolate)

# Escaped braces for literals
print(f"Use {{braces}} for literal braces")
# Output: "Use {braces} for literal braces"

# Works with single or double quotes
msg = f'Hello {name}!'

# COMMON MISTAKES:
# ❌ f "text"     - Space between f and quote
# ❌ f"${var}"    - Dollar sign (that's JavaScript, not Python)
# ✅ f"text"      - Correct
# ✅ f"{var}"     - Correct
```

### Functions
```go
func add(a, b) {
    return a + b
}

func factorial(n) {
    if n <= 1 {
        return 1
    }
    return n * factorial(n - 1)
}

# Anonymous functions (lambdas)
f = func(x) { return x * 2 }
print(f(5))  # 10

# Inline lambda
result = func(a, b) { return a + b }(3, 4)  # 7

# Pass lambda as argument
func apply(fn, x) { return fn(x) }
result = apply(func(n) { return n * 3 }, 5)  # 15

# Return lambda (closure)
func multiplier(factor) {
    return func(x) { return x * factor }
}
times3 = multiplier(3)
print(times3(10))  # 30
```

### Compound Assignment Operators
```go
# All standard compound assignment operators are supported
x = 10
x += 5   # x = x + 5  → x is now 15
x -= 3   # x = x - 3  → x is now 12
x *= 2   # x = x * 2  → x is now 24
x /= 4   # x = x / 4  → x is now 6
x %= 4   # x = x % 4  → x is now 2

# Works with array elements
arr = [10, 20, 30]
arr[0] += 5   # arr[0] is now 15
arr[1] *= 2   # arr[1] is now 40

# Works with object properties
obj = {x: 10, y: 20}
obj.x += 5    # obj.x is now 15
obj.y /= 2    # obj.y is now 10

# Can be used in complex expressions
count = 0
for i = 0; i < 10; i += 1 {
    count += i   # Accumulate sum
}
```

### Multiple Assignment (Destructuring)
```go
# Assign multiple variables at once from an array
a, b, c = [1, 2, 3]
[a, b] = [3, 4]        # bracket form
a, b = b, a          # right side may be a list: swap
print(a)  # 1
print(b)  # 2
print(c)  # 3

# From function return values
func getCoords() {
    return [10, 20]
}
x, y = getCoords()

# Swap values
a = 1
b = 2
temp = [b, a]
a, b = temp  # Now a=2, b=1

# Works with Grid.find()
grid = Grid([[".", "S"], [".", "."]])
x, y = grid.find(func(v) { return v == "S" })
print(f"Found at ({x}, {y})")  # Found at (1, 0)

# Fewer values assigns null to remaining variables
a, b, c = [1, 2]  # c becomes null
```

### Grid Object
```go
# Create a Grid from 2D array (useful for Advent of Code)
grid = Grid([
    [".", "#", "."],
    ["#", ".", "#"],
    [".", ".", "."]
])

# Grid properties
print(grid.width)   # 3
print(grid.height)  # 3
print(grid.diags)   # false (default: 4-directional)

# Get and set values (x, y)
val = grid.get(1, 1)  # Get value at (1, 1)
grid.set(0, 0, "X")   # Set value at (0, 0)

# Check bounds
if grid.inBounds(x, y) {
    print(grid.get(x, y))
}

# Find specific value
pos = grid.find(func(v) { return v == "S" })
if pos != null {
    x, y = pos
    print(f"Start at ({x}, {y})")
}

# Count occurrences
wallCount = grid.count("#")

# Visit all cells
grid.visit(func(x, y, value) {
    print(f"Cell ({x}, {y}) = {value}")
})

# Visit neighbors with callback (4-directional by default)
grid.neighbors(1, 1, func(x, y, value) {
    print(f"Neighbor at ({x}, {y}) = {value}")
})

# Include diagonals (8-directional)
grid.diags = true
grid.neighbors(1, 1, func(x, y, value) {
    print(f"Neighbor at ({x}, {y}) = {value}")  # Now includes diagonals
})

# Visualize the grid (has sensible defaults)
grid.colorMap = {
    ".": "white",
    "#": "black",
    "S": "green",
    "E": "red"
}
grid.cellSize = 20  # Pixel size (default: 10)
grid.draw()  # Renders to canvas
```

### Control Flow
```go
# If statements
if x > 10 {
    print("Big")
} elsif x > 5 {
    print("Medium")
} else {
    print("Small")
}

# Multiple elsif branches
score = 75
if score >= 90 {
    print("A")
} elsif score >= 80 {
    print("B")
} elsif score >= 70 {
    print("C")
} else {
    print("F")
}

# For loops
for i in range(10) {
    print(i)
}

for item in [1, 2, 3] {
    print(item)
}

# For loop with index and value (enumerate)
for i, v in ["a", "b", "c"] {
    print(i, v)  # 0 a, 1 b, 2 c
}

# For loop over map keys and values
for k, v in {x: 10, y: 20} {
    print(k, v)  # x 10, y 20
}

# While loops
while x < 100 {
    x = x * 2
}

# Break - exit loop early
for i in range(100) {
    if i > 10 { break }
    print(i)
}

# Continue - skip to next iteration
for i in range(10) {
    if i % 2 == 0 { continue }  # Skip even numbers
    print(i)  # Only prints odd numbers
}
```

### Operators

**Membership/Containment: `in`**
```go
# Check if key exists in map
config = {"debug": true, "timeout": 30}
if "debug" in config {
    print("Debug mode available")
}

# Check if element exists in array
primes = [2, 3, 5, 7, 11]
if 7 in primes {
    print("7 is prime")
}

# Check if substring exists in string
text = "hello world"
if "world" in text {
    print("Found 'world'")
}

# Combine with not
if "admin" not in users {
    print("Admin user missing")
}

# Use with variables
key = "status"
if key in response {
    print(f"Status: {response[key]}")
}
```

**Ternary Operator: `? :`**
```go
# Conditional expression: condition ? true_value : false_value
age = 20
status = age >= 18 ? "adult" : "minor"
print(status)  # "adult"

# Find max/min
a = 10
b = 20
max = a > b ? a : b
print(max)  # 20

# Nested ternary
score = 85
grade = score >= 90 ? "A" : score >= 80 ? "B" : score >= 70 ? "C" : "F"
print(grade)  # "B"

# Inline in expressions
result = (x > 0 ? x : -x) * 2  # x.abs() * 2
```

**Elvis Operator: `?:` (Default Values)**
```go
# Returns left if truthy, otherwise right
# Similar to || in JavaScript, but for default values

# Use default when value is null/undefined/falsey
name = user_input ?: "Anonymous"
port = config["port"] ?: 8080
count = map["count"] ?: 0

# Chain multiple defaults
value = option1 ?: option2 ?: option3 ?: "final default"

# Common pattern: configuration with defaults
config = {"host": "localhost"}
host = config["host"] ?: "0.0.0.0"
port = config["port"] ?: 3000
debug = config["debug"] ?: false

print(f"Server: {host}:{port}")

# With map access
m = {"a": 1, "b": null}
val_a = m["a"] ?: 100  # 1 (exists and truthy)
val_b = m["b"] ?: 100  # 100 (exists but null/falsey)
val_c = m["c"] ?: 100  # 100 (doesn't exist, returns undefined)
```

**Null-coalescing `??`, `??=` and optional chaining `?.`**
```go
# ?? falls back only for null/undefined; ?: falls back for any falsy value
n = 0
print(n ?? 5)          # 0
print(n ?: 5)          # 5
m = {}
m.items ??= []         # assign only if null/missing
m["k"] ??= 0

# ?. gives null instead of an error when the left side is null; the rest of the chain is skipped
s = null
print(s?.len())        # null
print(s?.a.b.c)        # null
print(m?.items?.len() ?? 0)
print(arr?.[0], f?.(3))   # optional index / call
```

**Difference: `in` vs `undefined`**
```go
# 'in' checks key existence (even if value is null)
m = {"a": 1, "b": null}

print("b" in m)        # true (key exists)
print(m["b"] == null)  # true (value is null)

print("c" in m)            # false (key doesn't exist)
print(m["c"] == undefined) # true (returns undefined)

# Best practice: use 'in' to check existence
if "key" in map {
    # Key exists (value might be null, but key is present)
}

if map["key"] == undefined {
    # Value is undefined; it might be present, or a default may be created
}
```

## Built-in Functions

### 2D Graphics
```go
init_2d(gridSize, cellSize)           # Initialize 2D grid mode
init_2d([rows, cols], cellSize)       # Non-square grid
set_cell(row, col, color)             # Color a grid cell
clear_canvas()                         # Clear the canvas

# Pixel-level drawing
set_pixel(x, y, color)                
draw_line(x1, y1, x2, y2, color, width)
draw_circle(x, y, radius, color, fill)
draw_rect(x, y, width, height, color, fill)
```

You can use a Point instead of the x/y pair:

```go
set_cell(Point(2, 1), "red")       # column 2, row 1
set_pixel(Point(4, 5), "blue")
draw_line(Point(0, 0), Point(10, 5), "green", 2)
draw_circle(Point(5, 5), 3, "red")
draw_rect(Point(1, 2), 5, 4, "blue")
```

`draw_line` accepts a Point for either endpoint. `draw_rect` uses a Point
for its origin; width and height remain numbers. In 2D, a Point's z is ignored.

### 3D Graphics
```go
init_3d(voxelSize, spacing)           # Initialize 3D mode
set_voxel(x, y, z, color)            # Place a voxel
remove_voxel(x, y, z)                 # Remove a voxel
get_voxel(x, y, z)                    # Check if voxel exists
clear_3d()                            # Clear all voxels

# Manual batching (optional - animate() does this automatically)
begin_3d_batch()
end_3d_batch()
```

`set_voxel(point, color)`, `remove_voxel(point)`, and `get_voxel(point)` accept
Points. A 2D Point uses z = 0; a 3D Point supplies all three coordinates.

### Animation
```go
animate(callback, options)            # Start animation loop (60fps)
                                      # Callback receives elapsed time
                                      # Return false to stop
animate(callback, {                   # With options
    clear3d: true,                    # Auto-clear 3D scene
    batch3d: true                     # Auto-batch 3D updates
})
stop_animation()                      # Stop current animation

# Animation Recording
record_animation()                    # Start recording frames
save_animation_gif('file.gif', 33)    # Save as animated GIF (delay in ms)
stop_recording()                      # Stop recording
clear_recording()                     # Clear recorded frames
get_animation_frames()                # Get frame count & metadata
```

### Color Helpers
```go
rgb(r, g, b)                          # rgb(255, 0, 0) → "#ff0000"
hsl(h, s, l)                          # hsl(180, 70, 50) → "#26b8b8"
```

### Math
```go
x.abs()                                # Absolute value
x.sqrt()                               # Square root
x.pow(y)                             # x raised to y
x.floor()                              # Round down
x.ceil()                               # Round up
x.round()                              # Round to nearest
x.sin(), x.cos(), x.tan()               # Trigonometry (radians)
min(a, b, ...)                       # Minimum value
min(a, b, ...)                       # Minimum value
max(a, b, ...)                       # Maximum value
val.clamp(min, max)                  # Constrain val between min and max
start.lerp(end, t)                   # Linear interpolate between start and end
x.sign()                               # Returns 1, -1, or 0
random()                              # Random float [0, 1)
```

### Timing & Benchmarking
```go
time()                                # Current Unix timestamp (ms)
clock()                               # High-precision timer (ms)
benchmark(func, iterations)           # Measure execution time
assert(condition, message)            # Throw error if condition is false
```

**Example - Runtime checks:**
```go
# Validate assumptions
x = 5
assert(x > 0, "x must be positive")
assert(arr.len() == 10, "Expected 10 elements")

# Test your code
func add(a, b) { return a + b }
assert(add(2, 3) == 5, "add() broken")
print("All tests passed!")
```

### Input Data (for AoC)
```go
input_string()                        # Get raw input as string (from active input)
input_string("filename")              # Get raw input from named input file
input_lines()                         # Split input into line array (from active input)
input_lines("filename")               # Split named input into line array
input_lines(int)                      # Transform each line of active input
input_lines("filename", int)          # Transform each line of named input
input_grid()                          # Parse as a character Grid (from active input); rows readable as grid[y]
input_grid("int")                     # Parse as 2D integer grid (auto-detect separator: comma or space)
input_grid("digit")                   # One integer per character: "123" -> [1, 2, 3] (digit-map grids)
input_grid("float", ",")              # Parse as 2D float grid with comma separator
input_grid("char", "", "filename")    # Parse named input as character grid
# "int"/"float" rows with no comma or space (e.g. "12345") are an error, not one big number:
# use "digit" for one digit per cell, or pass a separator explicitly.
```

**Example - Read multiple input files:**
```go
# Read from active input
data = input_string()

# Read from named inputs
test1 = input_string("test1")
test2 = input_string("test2")

# Process grid from specific file
grid = input_grid("int", " ", "puzzle_input")
```

### Puzzle helpers

```go
arr_or_set.sum()                 # also min(arr) / max(set)
(7).divmod(2)                    # [3, 1] (floored)
(255).toBase(2)                  # "11111111"; int("ff", 16) -> 255
"a 1 b -22".ints()               # [1, -22]
" a  b ".words()                 # ["a", "b"]
a[-1]  s[-1]  a[1:]  s[:-1]     # negative indexes and slices
3 not in arr
seen.add(x)                     # true if x was new
arr.any(pred)  arr.all(pred)    # pred optional (truthiness)
zip([1, 2], ["a", "b"])         # [[1, "a"], [2, "b"]] (shortest wins)
"a,b,c".count(",")              # 2 (substring count; arrays count equal elements)
grid.n4(p)  grid.n8(p)          # in-bounds neighbour Points (4 / 8 directions)
grid.points("#")                # every matching cell as a Point (or pass a predicate)
reach([0], next)                # BFS: Map state -> steps
reach([0], next, 3)             # ...limited to 3 steps
search.reach([0], next)         # same as reach
search.walk([0], next, init, step[, stop])  # BFS order, accumulator per state
search.best([0], next, init, step[, stop])  # cheapest-first by a numeric accumulator
search.path([0], next, goal)    # fewest-steps route [start, ..., goal], or null
search.dijkstra([0], next)      # weighted: Map state -> cheapest cost
search.dijkstra([0], next, goal)  # ...stops once a goal state is settled
grid.path(a, b, "#")            # grid helpers: route of Points, "#" cells are walls
```

`reach(starts, next[, maxDepth])` calls `next(state)` for an array of
neighbour states and returns every reachable state in BFS order with its
step count (`result.keys()` is the reachable set). States may be numbers,
strings, Points or arrays (compared by contents, e.g. `[x, y, dir]`); wrap a
single array start in an array: `reach([[0, 0]], next)`. Prune by not returning a
neighbour.

The `search` namespace holds the traversals (`reach` also stays a global).

`search.walk(starts, next, init, step[, stop])` and
`search.best(starts, next, init, step[, stop])` are the general forms: every state
carries an accumulator (a running cost, the route so far, a counter...) and you
supply the rules as callbacks, so no hand-written queue is needed.

- `next(state)` returns neighbour states (plain states, no costs).
- `init` is the starting accumulator of each start: a value, or a function of the start.
- `step(acc, from, to)` returns the accumulator for `to`, or `null` to prune that
  branch (`to` is then not marked seen and may be reached another way).
- `stop(state, acc)` (optional) ends the search once that state is settled.
- The result is a Map of state to its accumulator, in settle order, holding the
  states settled up to the stop. `walk` visits in BFS order and keeps the accumulator
  of the first arrival; `best` visits cheapest-first and requires numeric
  accumulators that never decrease (cost-so-far), keeping the cheapest arrival.

```go
w = [[2, 7], [3, 9]]   # ...your edge data
cost = search.best([1], func(s) { return nbrs(s) }, 0, func(acc, a, b) { return acc + w[b] })
route = search.walk([1], nbrs, func(s) { return [s] }, func(acc, a, b) { return acc.concat([b]) },
                    func(s, acc) { return s == goal })     # route[goal] is the path
tooFar = search.best([1], nbrs, 0, func(acc, a, b) { n = acc + w[b]; return n > 50 ? null : n })
```

`+` on two arrays concatenates them (same as `acc.concat([b])`). State that must
influence what is allowed (keys held, heading...) belongs in the *state*
(`[x, y, keys]`, compared by contents), not in the accumulator.

`search.path(starts, next, goal)` is the same BFS but returns the route as an array of
states from a start to the nearest goal, or `null` if none is reachable. `goal`
is a predicate function or a state (compared like a map key). Ties go to the
neighbour `next` listed first. Several starts may be given as an array or a set.

`search.dijkstra(starts, next[, goal])` is the weighted version: `next(state)` returns
`[[state, cost], ...]` with finite, non-negative costs. The result is a Map of
state to cheapest cost in the order states were settled. With a `goal` (predicate
or state) it stops as soon as a goal is settled, so the Map holds only states
settled up to then and `result[goal]` is its cost; without one it covers
everything reachable. Equal costs settle in the order they were discovered.

```go
cost = search.dijkstra([[0, 0]], func(s) { return nbrs(s).map(func(n) { return [n, w[n]] }) }, [9, 9])
route = search.path([[0, 0]], nbrs, [9, 9])
```

**Grid helpers.** `Grid` has the same searches over its cells, with `Point` states
(4-directional, 8 with `grid.diags = true`; neighbours in `n4` order):

```go
g.reach(start[, passable[, maxDepth]])  # Map Point -> steps
g.path(from, to[, passable])            # [Point, ...] from..to, or null
g.dijkstra(from, cost[, to])            # Map Point -> cheapest cost
```

`from` and `to` are 2D `Point`s inside the grid; `to` may also be a function of
the cell value (e.g. `func(c) { return c == "E" }`). `passable` is optional: a
function of the cell value that says whether you may step on it, or any other
value meaning "cells equal to this are walls" (`g.path(a, b, "#")`); omit it and
every cell is open. The start cell is never tested. `cost(cell)` is the price of
entering a cell (finite, non-negative); return `null` for a wall.

**Builtin objects are protected.** Assigning to `math` or `search` (including a
`func math` definition, a `for search in ...` variable or `math += 1`) is a runtime
error, so a stray name cannot silently replace them. A function parameter of that
name still shadows them locally. Plain builtin functions (`reach`, `range`...)
can still be reassigned.

### Utilities
```go
print(...)                            # Print to console (blue)
debug(...)                            # Print only when debug enabled (grey)
set_debug(enabled)                    # Enable/disable debug output
range(n)                              # [0, 1, ..., n-1]
range(start, end)                     # [start, ..., end-1]
min(a, b, ...)  max(arr_or_set)       # smallest / largest
zip(a, b, ...)                        # array of tuples, as long as the shortest input
```

### Methods, not functions
Almost everything that works on a value is a method: `s.len()`, `a.join(",")`,
`x.abs()`. The only global functions are `print`, `debug`, `assert`, `range`,
`min`, `max`, `zip`, `reach`, the converters (`int`, `float`, `str`, `bool`,
`bigint`, `fromCharCode`), constructors (`Set`, `Map`, `Point`, `Grid`, ...), and the
I/O, drawing, 3D, animation and timing functions.

Naming rules:
- Methods are camelCase.
- A bare verb mutates in place and returns `null`: `push`, `insert`, `clear`, `sort`, `reverse`.
- An `-ed` name returns a copy and leaves the receiver alone: `sorted`, `reversed`.
- `pop()` and `removeAt(i)` return the removed element; `remove(v)` returns whether `v` was present.

```go
a = [3, 1, 2]
a.sort()                              # a is [1, 2, 3]; returns null
b = a.reversed()                      # b is [3, 2, 1]; a unchanged
```

### Array Methods
```go
a.len()  a.length                     # length (also strings, maps, sets and other collections)
a.push(val)                           # append (returns null)
a.pop()                               # remove and return the last element
a.insert(index, val)                  # insert at index; negative counts from the end (returns null)
a.remove(val)                         # remove first occurrence; true if found
a.removeAt(index)                     # remove and return the element; negative counts from the end
a.clear()                             # remove all elements
a.slice(start, end)                   # sub-array (new); negative indexes work
a.concat(other)                       # combine (new); `a + b` does the same
a.merge(other)                        # same as concat for arrays
a.diff(other)  a.intersect(other)  a.union(other)   # set operations (new arrays)
a.sort(cmp=null)                      # sort in place
a.sorted(cmp=null)                    # sorted copy (maps: [key, value] pairs)
a.reverse()  a.reversed()             # in place / copy
a.join(sep)                           # join into a string
a.indexOf(v)  a.contains(v)           # search (-1 / false when missing)
a.count(v)                            # elements equal to v
a.sum()  a.any(pred)  a.all(pred)     # also on sets; pred optional (truthiness)
m.keys()  m.values()                  # map keys / values (a real key of that name wins)
```

### Type Conversion
```go
str(val)                              # Convert to string
int(val)                              # Convert to integer (floors floats, parses strings)
float(val)                            # Convert to float
bool(val)                             # Convert to boolean (truthy check)
```

### String Methods
```go
s.len()  s.length                     # length
s.substr(start, length)               # length optional
s.substring(start, end)               # [start, end); end optional; swaps/clamps like JS
s.slice(start, end)                   # end optional; negative indexes work
s.split(sep)  s.words()  s.ints()     # pieces / whitespace-separated words / integers found
s.upper()  s.lower()  s.trim()        # new strings
s.replace(search, replacement)        # all occurrences; search may be a regex
s.startsWith(p)  s.endsWith(p)        # prefix / suffix test
s.contains(sub)  s.indexOf(sub)       # search (-1 when missing)
s.count(sub)                          # non-overlapping occurrences
s.charAt(i)  s.charCode(i)            # character / Unicode code
fromCharCode(code)                    # character from code (global)
s.repeat(n)  s.reversed()             # new strings
```

### Number Methods
```go
x.abs()  x.sign()  x.sqrt()  x.pow(y)
x.floor()  x.ceil()  x.round()
x.sin()  x.cos()  x.tan()             # radians
x.clamp(lo, hi)  x.lerp(end, t)
x.divmod(d)  x.toBase(b)              # [quotient, remainder] (floored) / string in base 2-36
x.mod(d)                              # floored modulo: (-1).mod(5) == 4 (% keeps the dividend's sign)
x.gcd(y)  x.lcm(y)  x.digits()        # integers/BigInts; digits -> [1, 2, 3] of |x|, most significant first
x.min(y)  x.max(y)                    # same as min(x, y)
7.abs()  (-3).abs()                   # a literal needs parens only when negative: -3.abs() is -(3.abs())
```

### String Examples
```go
# Strings support method-call syntax with camelCase names
text = "  Hello World  "
text.upper()                          # "  HELLO WORLD  "
text.lower()                          # "  hello world  "
text.trim()                           # "Hello World"
text.trim().upper()                   # "HELLO WORLD" - methods chain!

# String searching and testing
"hello".startsWith("hel")             # true
"hello".endsWith("lo")                # true
"hello world".contains("world")       # true
"hello".indexOf("l")                  # 2 (first occurrence)

# String manipulation (returns new strings)
"hi".replace("i", "ey")               # "hey"
"a,b,c".split(",")                    # ["a", "b", "c"]
"hello".substring(1, 4)               # "ell"
"hello".slice(-2)                     # "lo" - negative indices supported!

# String properties
"hello".length                        # 5 (property, not method call)
```

### Array Examples
```go
# Arrays support method-call syntax
arr = [1, 2, 3]

# Mutating methods (modify in place)
arr.push(4)                           # arr is now [1, 2, 3, 4]
arr.pop()                             # returns 4, arr is now [1, 2, 3]
arr.insert(1, 99)                     # arr is now [1, 99, 2, 3]
arr.remove(99)                        # arr is now [1, 2, 3] (remove by value)
arr.removeAt(1)                       # removes at index
arr.clear()                           # arr is now []

# Non-mutating methods (return new arrays)
arr = [1, 2, 3]
arr.slice(1, 3)                       # [2, 3] - arr unchanged
arr.concat([4, 5])                    # [1, 2, 3, 4, 5] - arr unchanged
arr.reversed()                         # [3, 2, 1] - arr unchanged
[3, 1, 2].sorted(func(a, b) { return a - b })  # [1, 2, 3]; without a comparator numbers sort numerically

# Custom sort with comparator function
[3, 1, 2, 5, 4].sorted(func(a, b) { return b - a })  # [5, 4, 3, 2, 1] - descending

# Sort objects by property
people = [{name: "Bob", age: 30}, {name: "Alice", age: 25}]
people.sorted(func(a, b) { return a.age - b.age })  # Sort by age ascending

# Multi-field sort
data.sorted(func(a, b) {
    if a.priority != b.priority { return b.priority - a.priority }
    if a.name < b.name { return -1 }
    return 1
})

# Array searching
arr.indexOf(2)                        # 1
arr.contains(2)                       # true
[1, 2, 2, 3].count(2)                 # 2 (occurrences)

# Other array methods
["a", "b", "c"].join("-")             # "a-b-c"
[1, 2, 3].length                      # 3 (property, not method call)
```

### Higher-Order Array Methods
```go
# map - transform each element
arr = [1, 2, 3, 4]
doubled = arr.map(func(x) { return x * 2 })  # [2, 4, 6, 8]

# filter - keep elements matching predicate
evens = arr.filter(func(x) { return x % 2 == 0 })  # [2, 4]

# reduce - accumulate to single value
sum = arr.reduce(func(acc, x) { return acc + x }, 0)  # 10
product = [2, 3, 4].reduce(func(acc, x) { return acc * x })  # 24 (no initial)

# forEach - iterate with side effects
arr.forEach(func(x) { print(x) })

# find - first element matching predicate
found = arr.find(func(x) { return x > 2 })  # 3 (returns null if not found)

# some - true if any element matches
hasEven = arr.some(func(x) { return x % 2 == 0 })  # true

# every - true if all elements match
allPositive = arr.every(func(x) { return x > 0 })  # true

# Method chaining
result = [1, 2, 3, 4, 5]
    .filter(func(x) { return x % 2 == 0 })
    .map(func(x) { return x * 10 })  # [20, 40]

# With named functions
func double(x) { return x * 2 }
arr.map(double)  # [2, 4, 6, 8]
```
Array callbacks (`map`, `filter`, `forEach`, `find`, `some`, `every`) receive only the element, and `reduce` receives `(acc, element)`; use `for i, x in arr` when you need the index. This also means builtins work as callbacks: `["1", "2"].map(int)`.


### Regular Expressions
```go
# Create regex with r"..." literal (raw string - no escape processing)
pattern = r"\d+"                      # Match one or more digits
email = r"[\w.]+@[\w.]+\.[a-z]+"     # Match email pattern

# Regex methods
pattern.test(str)                     # Returns true/false if pattern matches
pattern.match(str)                    # Returns matched string or null
pattern.groups(str)                   # Returns array of capture groups or null
pattern.find_all(str)                 # Returns array of all matched strings
pattern.replace(str, replacement)     # Replace all matches with string
pattern.split(str)                    # Split string by pattern

# Named capture groups - groups() returns object instead of array
date_pattern = r"(?<year>\d{4})-(?<month>\d{2})-(?<day>\d{2})"
groups = date_pattern.groups("2025-12-01")
if groups {
    print(groups.year)                 # "2025" - access by name!
    print(groups.month)                # "12"
    print(groups["day"])               # "01" - bracket notation works too
}

# Example: Parse Advent of Code input
line = "Game 123: 4 red, 5 blue"
game_pattern = r"Game (\d+): (.+)"
groups = game_pattern.groups(line)
if groups {
    game_id = int(groups[0])           # Positional groups are arrays
    colors = groups[1]
}

# Example: Parse coordinates with named groups
coords = r"x=(?<x>-?\d+), y=(?<y>-?\d+)"
text = "Point at x=10, y=-20"
groups = coords.groups(text)
if groups {
    x = int(groups.x)                  # Named access
    y = int(groups.y)
    print("Position:", x, y)
}

# Example: Extract all numbers
numbers = r"\d+"
text = "Order #123 costs $45.99"
for match in numbers.find_all(text) {
    print(match)                       # "123", "45", "99"
}

# Example: Replace and split
r"\d+".replace("a1b2c3", "X")         # "aXbXcX"
r"\s+".split("hello  world")          # ["hello", "world"]

# Note: null is falsy, so you can use if match { ... }
if coords.match("Point: 10,20") {
    groups = coords.groups("Point: 10,20")
    # ...
}
```

## Examples

### 2D Checkerboard
```go
init_2d(20, 20)

for i in range(20) {
    for j in range(20) {
        if (i + j) % 2 == 0 {
            set_cell(i, j, "#4ec9b0")
        } else {
            set_cell(i, j, "#ce9178")
        }
    }
}
```

### 2D Wave Animation
```go
init_2d(30, 20)

func draw_wave(t) {
    clear_canvas()
    
    for x in range(30) {
        wave_height = (x * 0.3 + t * 2).sin() * 5 + 15
        y = wave_height.floor()
        
        for dy in range(y, 30) {
            brightness = 40 + dy * 2
            set_cell(dy, x, hsl(200, 80, brightness))
        }
    }
}

animate(draw_wave, 30)
```

### Bouncing Ball with State
```go
init_2d(20, 15)

state = {x: 10.0, y: 5.0, vx: 0.3, vy: 0.2, gravity: 0.02}

func draw_frame(t) {
    clear_canvas()
    
    # Update physics with dot notation
    state.vy = state.vy + state.gravity
    state.x = state.x + state.vx
    state.y = state.y + state.vy
    
    # Bounce off walls
    if state.x < 0 or state.x >= 20 {
        state.vx = -state.vx
        state.x = max(0, min(19, state.x))
    }
    if state.y >= 20 {
        state.vy = -state.vy * 0.8
        state.y = 20
    }
    
    # Draw ball
    ball_x = state.x.floor()
    ball_y = state.y.floor()
    set_cell(ball_y, ball_x, "#ff6b6b")
}

animate(draw_frame, 60)
```

### 3D Cube
```go
init_3d(1, 0.1)

size = 5
for x in range(size) {
    for y in range(size) {
        for z in range(size) {
            # Color based on position
            h = (x + y + z) * 360 / (size * 3)
            set_voxel(x, y, z, hsl(h, 70, 50))
        }
    }
}
```

### 3D Wave Animation
```go
init_3d(0.5, 0.05)

func draw_wave(t) {
    size = 20
    
    for x in range(size) {
        for z in range(size) {
            # Calculate wave height
            dist = ((x - size/2) ** 2 + (z - size/2) ** 2).sqrt()
            height = (dist * 0.5 - t * 3).sin() * 3 + 5
            y = height.floor()
            
            # Color based on height
            h = (y * 30 + t * 50) % 360
            set_voxel(x, y, z, hsl(h, 70, 60))
        }
    }
}

animate(draw_wave, 30, {clear3d: true, batch3d: true})
```

## IDE Features

- **F1** or **Ctrl+/** - Open help with searchable builtin functions
- **Ctrl+Space** - Autocomplete with function hints
- **Syntax highlighting** - Color-coded with line numbers
- **Error navigation** - Click errors to jump to line
- **Example dropdown** - Pre-built examples to learn from
- **Mode selector** - Switch between 2D, 3D, and Console-only modes
- **Input panels** - Multiple named inputs for AoC problems
- **Auto-save** - Code and inputs persist in localStorage
- **Share button (🔗)** - Generate compressed URL to share your code (60-80% compression)

## Sharing Code

Click the **🔗 Share** button in the toolbar to generate a shareable URL:

```
https://example.com/gridlang/?code=H4sIAAAAAAAA...
```

- **Compressed**: Uses gzip + base64 encoding (typically 60-80% smaller)
- **No backend**: All compression happens client-side
- **One-click copy**: URL is automatically copied to clipboard
- **Auto-load**: Opening a shared URL automatically loads the code
- **Privacy**: No data is stored on any server

Example workflow:
1. Write your GridLang code
2. Click 🔗 Share button
3. Copy the URL
4. Share with others via email, chat, GitHub issues, etc.
5. Recipients can run your code instantly by opening the link

## Architecture

- **Lexer** (`lexer.js`) - Full tokenization with 50+ token types
- **Parser** (`parser.js`) - Recursive descent parser generating AST
- **Compiler + VM** (`bytecode.js`, `vm.js`) - Bytecode compiler and stack VM; the single JS execution engine (browser and CLI)
- **Runtime** (`runtime.js`) - Shared values, collections, `Grid`, `Point`, regex
- **3D Renderer** (`renderer3d.js`) - Three.js with InstancedMesh batching
- **UI** (`ui.js`) - Editor, autocomplete, help system, examples
- **Platform** - Pure JavaScript, runs in browser and Node
- **Graphics** - HTML5 Canvas (2D) + Three.js r128 (3D)

## Performance

- **2D animations** - 60 FPS on large grids
- **3D animations** - 30+ FPS with 400+ voxels using batching
- **Startup** - Instant, no build step required

## License

Public domain - do whatever you want with it!
