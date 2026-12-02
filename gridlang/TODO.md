Things to add to the lang:
1. ~~URL code~~ DONE.
2. ~~basic regex~~ DONE.
3. ~~template strings~~ DONE.
4. ~~elif alias elsif~~ DONE.
5. ~~string and array methods~~ DONE.
6. ~~anonymous functions (lambdas)~~ DONE.
6.5. ~~for i, v in array and for k, v in map~~ DONE.
7. ~~higher order array methods (map, filter, reduce, forEach, find, some, every)~~ DONE.
8. ~~add stop option to animate~~ DONE (callback can return false to stop).
9. ~~save animation~~ DONE (record_animation(), save_animation('file.json'), get_animation_frames()).
## Open
10. **Unify `undefined` and `null`.** Pick one (leaning `null`). Today: missing map keys now read as `null`
    (all engines), but array out-of-range reads, missing function args/returns, `undefined` literal and
    destructuring defaults still produce `undefined`/mixed values. Decide semantics, remove the keyword
    or alias it, update goldens in `tests/conformance`.
11. ~~Go bytecode VM~~ DONE (`go/compile.go`, `go/vm.go`; tree-walker removed). Before/after numbers in `bench/results/`. Since then: unboxed numbers on the VM stack, range iterator, scope recycling, GOGC=400 (all done). Left: a shared-opcode disassembler to diff against the JS bytecode (see 12 for full unboxing).
12. *(Deferred, probably not worth it)* **Full unboxing in the Go port.** The VM stack/locals/globals already hold numbers unboxed (`slot{v,f}`), but arrays, maps and builtin args still box floats (`Value = any`). Making `Value` a tagged struct would touch ~4k lines (`builtins.go`, `collections.go`, `strutil.go`, `value.go`) and mainly help numeric array code (sieve, DP tables). Revisit only if those workloads matter; see `bench/results/`.
    Update: a small-integer box cache (`boxNum`, 0..65535) already removed much of the allocation cost (dijkstra 30->19 ms, loops_arith 224->180, memo_dp 181->153). If more is needed, prefer a typed `[]float64` backing for all-number arrays over a tagged `Value`.
