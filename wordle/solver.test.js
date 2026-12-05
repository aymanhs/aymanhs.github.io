(function () {
    "use strict";
    function equal(actual, expected, message) {
        if (JSON.stringify(actual) !== JSON.stringify(expected)) {
            throw new Error(`${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
        }
    }
    const solver = globalThis.WordleSolver;
    const c = (guess, answer) => ({ guess, code: solver.pattern(answer, guess) });
    equal(solver.encodeColors([0, 1, 2, 0, 0]), 45, "encode colors base 3");
    const one = [c("alley", "apple")];
    equal(solver.matches("apple", one), true, "answer matches its own feedback");
    equal(solver.matches("alley", one), false, "different feedback rejected");
    equal(solver.matches("maple", one), false, "yellow/green layout must match exactly");
    const dup = [c("bobby", "abbey")];
    equal(solver.matches("abbey", dup), true, "gray duplicate means no more copies");
    equal(solver.matches("bobby", dup), false, "all-green is not the same feedback");
    equal(solver.matches("zzzzz", dup), false, "missing letters rejected");
    equal(solver.matches("abbey", [...dup, c("crane", "abbey")]), true, "multiple rows all must hold");
    equal(solver.matches("abbey", [...dup, c("crane", "apple")]), false, "any failing row rejects");
    equal(solver.matches("anything", []), true, "no constraints match everything");
    equal(solver.pattern("apple", "alley"), 192, "duplicate yellows use available letters");
    equal(solver.pattern("abbey", "bobby"), 101, "greens consume letters before yellows");
    equal(solver.hardModeValid("apple", one), true, "hard mode allows known greens and moved yellows");
    equal(solver.hardModeValid("alley", one), false, "hard mode moves yellow letters elsewhere");
    equal(solver.hardModeValid("lpqae", one), false, "hard mode keeps green letters in place");
    equal(solver.hardModeValid("apple", [...one, c("ample", "apple")]), true, "repeated clues do not double-count known letters");
    equal(solver.inferColors("crane", ["crane", "crate"]), [2, 2, 2, null, 2], "infer only colors shared by every candidate");
    equal(solver.inferColors("cr", ["crane"]), [null, null, null, null, null], "partial guesses do not infer feedback");
    (async () => {
        const words = ["cable", "fable", "gable", "table"];
        const ranked = await solver.rank([...words, "fight"], words);
        equal(ranked[0].word, "fight", "exploratory word distinguishes all answers");
        equal(ranked[0].expectedRemaining, 1, "expected remaining is the weighted feedback partition size");
        equal(ranked[0].possible, false, "exploratory word marked as such");
        equal(ranked[1].expectedRemaining, 2.5, "possible word leaves one group of three and one of one");
        equal((await solver.rank(["fight", "cable"], ["cable"]))[0].word, "cable", "prefer solution when scores tie");
        equal(await solver.rank(["fight"], words, () => false), [], "cancel stale rankings");
        equal(await solver.rank(["fight"], []), [], "no candidates");
        const many = Array.from({ length: 301 }, () => "apple");
        equal((await solver.rank(["zzzzz"], many))[0].expectedRemaining, 301, "sample estimate accounts for all answers in one bucket");
        console.log("Wordle solver tests passed");
    })().catch(error => setTimeout(() => { throw error; }));
})();
