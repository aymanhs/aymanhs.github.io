package main

import (
	"container/heap"
	"math"
)

// Generic state-space search shared by the `search` namespace (callbacks) and
// the Grid helpers (grid.reach / grid.path / grid.dijkstra).
//
//   search.reach(starts, next[, maxDepth])  Map state -> steps, BFS order
//   search.path(starts, next, goal)         [start, ..., goal] or null
//   search.dijkstra(starts, next[, goal])   Map state -> cost, settle order
//
// States use map-key equality (numbers, strings, Points, arrays by contents).
// `reach` is also kept as a global.

type edge struct {
	state Value
	cost  float64
}

// startStates: an array or set holds several starts, anything else is one.
func startStates(v Value) []Value {
	if s, ok := seqValues(v); ok {
		return s
	}
	return []Value{v}
}

// goalFn turns a goal argument into a predicate: a function is called, any other
// value is a state compared with map-key equality.
func goalFn(in *Interp, goal Value) func(Value) bool {
	if isCallable(goal) {
		return func(s Value) bool { return truthy(in.call(goal, []Value{s})) }
	}
	k := mkey(goal)
	return func(s Value) bool { return mkey(s) == k }
}

func searchReach(starts []Value, next func(Value) []Value, maxDepth float64) *Map {
	dist := NewMap()
	var frontier []Value
	for _, s := range starts {
		if !dist.Has(s) {
			dist.Set(s, 0.0)
			frontier = append(frontier, s)
		}
	}
	for depth := 1.0; len(frontier) > 0 && depth <= maxDepth; depth++ {
		var nxt []Value
		for _, v := range frontier {
			for _, n := range next(v) {
				if !dist.Has(n) {
					dist.Set(n, depth)
					nxt = append(nxt, n)
				}
			}
		}
		frontier = nxt
	}
	return dist
}

func searchPath(starts []Value, next func(Value) []Value, goal func(Value) bool) Value {
	type node struct {
		state  Value
		parent int
	}
	var nodes []node
	seen := NewMap()
	for _, s := range starts {
		if !seen.Has(s) {
			seen.Set(s, 0.0)
			nodes = append(nodes, node{s, -1})
		}
	}
	for i := 0; i < len(nodes); i++ {
		if goal(nodes[i].state) {
			var rev []Value
			for j := i; j >= 0; j = nodes[j].parent {
				rev = append(rev, nodes[j].state)
			}
			for l, r := 0, len(rev)-1; l < r; l, r = l+1, r-1 {
				rev[l], rev[r] = rev[r], rev[l]
			}
			return newArr(rev)
		}
		for _, n := range next(nodes[i].state) {
			if !seen.Has(n) {
				seen.Set(n, 0.0)
				nodes = append(nodes, node{n, i})
			}
		}
	}
	return nil
}

func searchDijkstra(starts []Value, next func(Value) []edge, goal func(Value) bool) *Map {
	dist, best := NewMap(), NewMap()
	h := &costHeap{}
	for _, s := range starts {
		if !best.Has(s) {
			best.Set(s, 0.0)
			heap.Push(h, costItem{0, h.seq, s})
			h.seq++
		}
	}
	for h.Len() > 0 {
		it := heap.Pop(h).(costItem)
		if dist.Has(it.state) {
			continue
		}
		dist.Set(it.state, it.cost)
		if goal != nil && goal(it.state) {
			break
		}
		for _, e := range next(it.state) {
			if dist.Has(e.state) {
				continue
			}
			nc := it.cost + e.cost
			if b, ok := best.Lookup(e.state); !ok || nc < b.(float64) {
				best.Set(e.state, nc)
				heap.Push(h, costItem{nc, h.seq, e.state})
				h.seq++
			}
		}
	}
	return dist
}

// searchWalk is the generic FIFO (BFS-order) search: every state carries an
// accumulator that step() derives from its parent's; step returns (acc, false)
// to prune. The result holds the states settled so far, in settle order.
func searchWalk(starts []Value, next func(Value) []Value, init func(Value) Value,
	step func(acc, from, to Value) (Value, bool), stop func(state, acc Value) bool) *Map {
	type item struct{ state, acc Value }
	out, seen := NewMap(), NewMap()
	var queue []item
	for _, s := range starts {
		if !seen.Has(s) {
			seen.Set(s, 0.0)
			queue = append(queue, item{s, init(s)})
		}
	}
	for i := 0; i < len(queue); i++ {
		it := queue[i]
		out.Set(it.state, it.acc)
		if stop != nil && stop(it.state, it.acc) {
			break
		}
		for _, n := range next(it.state) {
			if seen.Has(n) {
				continue
			}
			if na, ok := step(it.acc, it.state, n); ok {
				seen.Set(n, 0.0)
				queue = append(queue, item{n, na})
			}
		}
	}
	return out
}

// searchBest is searchWalk ordered by a numeric accumulator (cheapest first,
// ties in discovery order). step must not decrease the accumulator.
func searchBest(starts []Value, next func(Value) []Value, init func(Value) float64,
	step func(acc float64, from, to Value) (float64, bool), stop func(state Value, acc float64) bool) *Map {
	dist, best := NewMap(), NewMap()
	h := &costHeap{}
	for _, s := range starts {
		if !best.Has(s) {
			c := init(s)
			best.Set(s, c)
			heap.Push(h, costItem{c, h.seq, s})
			h.seq++
		}
	}
	for h.Len() > 0 {
		it := heap.Pop(h).(costItem)
		if dist.Has(it.state) {
			continue
		}
		dist.Set(it.state, it.cost)
		if stop != nil && stop(it.state, it.cost) {
			break
		}
		for _, n := range next(it.state) {
			if dist.Has(n) {
				continue
			}
			nc, ok := step(it.cost, it.state, n)
			if !ok {
				continue
			}
			if b, seen := best.Lookup(n); !seen || nc < b.(float64) {
				best.Set(n, nc)
				heap.Push(h, costItem{nc, h.seq, n})
				h.seq++
			}
		}
	}
	return dist
}

type costItem struct {
	cost  float64
	seq   int
	state Value
}

// costHeap orders by cost, then insertion order (deterministic ties).
type costHeap struct {
	items []costItem
	seq   int
}

func (h *costHeap) Len() int { return len(h.items) }
func (h *costHeap) Less(i, j int) bool {
	a, b := h.items[i], h.items[j]
	return a.cost < b.cost || (a.cost == b.cost && a.seq < b.seq)
}
func (h *costHeap) Swap(i, j int) { h.items[i], h.items[j] = h.items[j], h.items[i] }
func (h *costHeap) Push(x any)    { h.items = append(h.items, x.(costItem)) }
func (h *costHeap) Pop() any {
	n := len(h.items) - 1
	it := h.items[n]
	h.items = h.items[:n]
	return it
}

// ---- callback adapters (script functions -> Go callbacks) ----

func stateNext(in *Interp, fn Value, who string) func(Value) []Value {
	return func(s Value) []Value {
		ns, ok := seqValues(in.call(fn, []Value{s}))
		if !ok {
			throwf("%s() next function must return an array", who)
		}
		return ns
	}
}

func edgeNext(in *Interp, fn Value) func(Value) []edge {
	const msg = "dijkstra() next function must return an array of [state, cost] pairs"
	return func(s Value) []edge {
		ps, ok := seqValues(in.call(fn, []Value{s}))
		if !ok {
			throwf(msg)
		}
		out := make([]edge, 0, len(ps))
		for _, p := range ps {
			pr, ok := p.(*Array)
			if !ok || len(pr.A) != 2 {
				throwf(msg)
			}
			out = append(out, edge{pr.A[0], checkCost(pr.A[1], "dijkstra() costs must be finite non-negative numbers")})
		}
		return out
	}
}

func checkCost(v Value, msg string) float64 {
	w, ok := v.(float64)
	if !ok || w < 0 || math.IsNaN(w) || math.IsInf(w, 0) {
		throwf("%s", msg)
	}
	return w
}

// walkArgs unpacks (starts, next, init, step[, stop]) shared by walk and best.
func walkArgs(in *Interp, who string, a []Value) (starts []Value, next func(Value) []Value, init Value, step Value, stop Value) {
	step = arg(a, 3)
	if !isCallable(step) {
		throwf("%s() requires a step function", who)
	}
	stop = arg(a, 4)
	if !isUndef(stop) && !isCallable(stop) {
		throwf("%s() stop must be a function", who)
	}
	return startStates(arg(a, 0)), stateNext(in, arg(a, 1), who), arg(a, 2), step, stop
}

// createSearch builds the `search` namespace.
func createSearch(reach *Builtin) *Map {
	m := NewMap()
	m.Set("reach", reach)
	add := func(name string, fn func(in *Interp, a []Value) Value) {
		m.Set(name, &Builtin{Name: name, Fn: fn})
	}
	// walk(starts, next, init, step[, stop]): generic BFS-order search with an accumulator.
	add("walk", func(in *Interp, a []Value) Value {
		starts, next, init, step, stop := walkArgs(in, "search.walk", a)
		initFn := func(s Value) Value {
			if isCallable(init) {
				return in.call(init, []Value{s})
			}
			if isUndef(init) {
				return nil
			}
			return init
		}
		stepFn := func(acc, from, to Value) (Value, bool) {
			r := in.call(step, []Value{acc, from, to})
			return r, !(r == nil || isUndef(r))
		}
		var stopFn func(state, acc Value) bool
		if isCallable(stop) {
			stopFn = func(s, acc Value) bool { return truthy(in.call(stop, []Value{s, acc})) }
		}
		return searchWalk(starts, next, initFn, stepFn, stopFn)
	})
	// best(starts, next, init, step[, stop]): like walk, cheapest-first by a numeric accumulator.
	add("best", func(in *Interp, a []Value) Value {
		starts, next, init, step, stop := walkArgs(in, "search.best", a)
		const msg = "search.best() accumulators must be finite numbers that never decrease"
		initFn := func(s Value) float64 {
			v := init
			if isCallable(init) {
				v = in.call(init, []Value{s})
			}
			return checkCost(v, msg)
		}
		stepFn := func(acc float64, from, to Value) (float64, bool) {
			r := in.call(step, []Value{acc, from, to})
			if r == nil || isUndef(r) {
				return 0, false
			}
			nc := checkCost(r, msg)
			if nc < acc {
				throwf("%s", msg)
			}
			return nc, true
		}
		var stopFn func(state Value, acc float64) bool
		if isCallable(stop) {
			stopFn = func(s Value, acc float64) bool { return truthy(in.call(stop, []Value{s, acc})) }
		}
		return searchBest(starts, next, initFn, stepFn, stopFn)
	})
	add("path", func(in *Interp, a []Value) Value {
		if isUndef(arg(a, 2)) {
			throwf("search.path() requires a goal")
		}
		return searchPath(startStates(arg(a, 0)), stateNext(in, arg(a, 1), "search.path"), goalFn(in, arg(a, 2)))
	})
	add("dijkstra", func(in *Interp, a []Value) Value {
		var goal func(Value) bool
		if !isUndef(arg(a, 2)) {
			goal = goalFn(in, arg(a, 2))
		}
		return searchDijkstra(startStates(arg(a, 0)), edgeNext(in, arg(a, 1)), goal)
	})
	return m
}

// installSearch registers the global `reach` and the `search` namespace.
func (in *Interp) installSearch() {
	reach := &Builtin{Name: "reach", Fn: func(in *Interp, a []Value) Value {
		maxDepth := math.Inf(1)
		if f, ok := arg(a, 2).(float64); ok {
			maxDepth = f
		}
		return searchReach(startStates(arg(a, 0)), stateNext(in, arg(a, 1), "reach"), maxDepth)
	}}
	in.setGlobal("reach", reach)
	in.setGlobal("search", createSearch(reach))
	in.protected = map[string]bool{"math": true, "search": true, "hash": true}
}

// ---- Grid helpers: grid.reach / grid.path / grid.dijkstra ----
//
// Moves are 4-directional (8 when grid.diags is set), in n4/neighbors order
// (up, left, right, down). States are Points. `passable` is optional: a function
// of the cell value, or any other value meaning "cells equal to this are walls".

func (g *Grid) pointArg(v Value, who string) *Point {
	p, ok := v.(*Point)
	if !ok || p.HasZ || !g.inBounds(p.X, p.Y) || p.X != math.Trunc(p.X) || p.Y != math.Trunc(p.Y) {
		throwAt(g.in.lastLine, g.in.lastCol, "TypeError", "Grid.%s() requires an in-bounds 2D Point", who)
	}
	return p
}

func (g *Grid) wallTest(in *Interp, v Value) func(Value) bool {
	switch {
	case isUndef(v) || v == nil:
		return func(Value) bool { return true }
	case isCallable(v):
		return func(c Value) bool { return truthy(in.call(v, []Value{c})) }
	}
	return func(c Value) bool { return !equalValues(c, v) }
}

// stepper yields the in-bounds Point neighbours of p whose cell satisfies ok.
func (g *Grid) stepper(ok func(cell Value) bool) func(Value) []Value {
	dirs := [][2]float64{{0, -1}, {-1, 0}, {1, 0}, {0, 1}}
	if g.Diags {
		dirs = [][2]float64{{-1, -1}, {0, -1}, {1, -1}, {-1, 0}, {1, 0}, {-1, 1}, {0, 1}, {1, 1}}
	}
	return func(s Value) []Value {
		p := s.(*Point)
		var out []Value
		for _, d := range dirs {
			nx, ny := p.X+d[0], p.Y+d[1]
			if g.inBounds(nx, ny) && ok(g.cell(nx, ny)) {
				out = append(out, &Point{X: nx, Y: ny})
			}
		}
		return out
	}
}

func (g *Grid) searchMember(name string) Value {
	switch name {
	case "reach": // reach(start[, passable[, maxDepth]]) -> Map Point -> steps
		return method(name, func(in *Interp, a []Value) Value {
			start := g.pointArg(arg(a, 0), "reach")
			maxDepth := math.Inf(1)
			if f, ok := arg(a, 2).(float64); ok {
				maxDepth = f
			}
			return searchReach([]Value{start}, g.stepper(g.wallTest(in, arg(a, 1))), maxDepth)
		})
	case "path": // path(from, to[, passable]) -> [Point, ...] or null; to is a Point or a cell predicate
		return method(name, func(in *Interp, a []Value) Value {
			from := g.pointArg(arg(a, 0), "path")
			to := arg(a, 1)
			if isUndef(to) {
				throwAt(in.lastLine, in.lastCol, "TypeError", "Grid.path() requires a goal")
			}
			var goal func(Value) bool
			if isCallable(to) {
				goal = func(s Value) bool {
					p := s.(*Point)
					return truthy(in.call(to, []Value{g.cell(p.X, p.Y)}))
				}
			} else {
				goal = goalFn(in, g.pointArg(to, "path"))
			}
			return searchPath([]Value{from}, g.stepper(g.wallTest(in, arg(a, 2))), goal)
		})
	case "dijkstra": // dijkstra(from, cost[, to]) -> Map Point -> cost; cost(cell) is the price of entering a cell, null = wall
		return method(name, func(in *Interp, a []Value) Value {
			from := g.pointArg(arg(a, 0), "dijkstra")
			cost := arg(a, 1)
			if !isCallable(cost) {
				throwAt(in.lastLine, in.lastCol, "TypeError", "Grid.dijkstra() requires a cost function")
			}
			var goal func(Value) bool
			if to := arg(a, 2); !isUndef(to) {
				if isCallable(to) {
					goal = func(s Value) bool {
						p := s.(*Point)
						return truthy(in.call(to, []Value{g.cell(p.X, p.Y)}))
					}
				} else {
					goal = goalFn(in, g.pointArg(to, "dijkstra"))
				}
			}
			dirs := g.stepper(func(Value) bool { return true })
			next := func(s Value) []edge {
				var out []edge
				for _, n := range dirs(s) {
					p := n.(*Point)
					c := in.call(cost, []Value{g.cell(p.X, p.Y)})
					if c == nil || isUndef(c) || c == false {
						continue
					}
					out = append(out, edge{n, checkCost(c, "Grid.dijkstra() cost must be a finite non-negative number, or null for a wall")})
				}
				return out
			}
			return searchDijkstra([]Value{from}, next, goal)
		})
	}
	return nil
}
