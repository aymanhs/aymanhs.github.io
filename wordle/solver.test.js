(function () {
    "use strict";
    function equal(actual, expected, message) {
        if (JSON.stringify(actual) !== JSON.stringify(expected)) {
            throw new Error(`${message}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
        }
    }
    const solver = globalThis.WordleSolver;
    const clues = { green: ["a", "", "", "", "e"], yellowPositions: ["", "l", "", "", ""], absent: "rty" };
    equal(solver.matches("apple", clues), true, "matching combined clues");
    equal(solver.matches("ample", clues), true, "alternative match");
    equal(solver.matches("angle", clues), true, "yellow letter present");
    equal(solver.matches("alike", clues), false, "yellow excluded position");
    equal(solver.matches("addle", { ...clues, absent: "d" }), false, "absent letter excluded");
    equal(solver.matches("maple", clues), false, "green position required");
    equal(solver.matches("abide", clues), false, "yellow letter required");
    equal(solver.matches("apple", { ...clues, yellowPositions: ["", "ll", "", "", ""] }), true, "repeated yellow input means presence only");
    const multiplePositions = { green: ["", "", "", "", ""], yellowPositions: ["p", "la", "l", "", ""], absent: "" };
    equal(solver.matches("apple", multiplePositions), true, "yellow positions from multiple rows match");
    equal(solver.matches("amble", multiplePositions), false, "yellow-position letter must be present");
    equal(solver.matches("place", multiplePositions), false, "yellow excluded in first position");
    equal(solver.matches("alple", multiplePositions), false, "yellow excluded in second position");
    equal(solver.matches("aplle", multiplePositions), false, "yellow excluded in third position");
    equal(solver.pattern("apple", "alley"), 192, "duplicate yellows use available letters");
    equal(solver.pattern("abbey", "bobby"), 101, "greens consume letters before yellows");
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
