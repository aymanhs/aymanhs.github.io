(function () {
    "use strict";

    const LEN = 5;
    const MAX_ROWS = 6;
    const NAMES = ["gray", "yellow", "green"];

    const gridEl = document.getElementById("grid");
    const kbd = document.getElementById("kbd");
    const countEl = document.getElementById("count");
    const resultsEl = document.getElementById("results");
    const resetBtn = document.getElementById("reset");

    const blank = () => ({ word: "", colors: Array(LEN).fill(null) });
    const complete = row => row.word.length === LEN;
    const hasFeedback = row => row.colors.every(color => color !== null);

    let rows = [blank()];
    let active = 0;
    let lastKey = null;
    let requestId = 0;
    let candidates = [];
    let shown = 0;

    function collectConstraints(limit = rows.length) {
        const constraints = [];
        for (let i = 0; i < limit; i++) {
            const row = rows[i];
            if (!complete(row)) break;
            if (!WordleSolver.hardModeValid(row.word, constraints)) {
                return { constraints, issue: `Guess ${i + 1} must keep green letters in place and use yellow letters elsewhere.` };
            }
            if (!hasFeedback(row)) {
                return { constraints, issue: `Finish marking the colors for guess ${i + 1}.` };
            }
            const constraint = { guess: row.word, code: WordleSolver.encodeColors(row.colors) };
            constraints.push(constraint);
        }
        return { constraints, issue: "" };
    }

    function answersFor(constraints) {
        return WORDLE_WORDS.filter(word => WordleSolver.matches(word, constraints));
    }

    // Keep one empty row after the last completed guess.
    function normalize() {
        if (complete(rows[rows.length - 1]) && rows.length < MAX_ROWS) {
            rows.push(blank());
            if (active === rows.length - 2) active = rows.length - 1;
        }
    }

    function setWord(index, text) {
        const row = rows[index];
        row.word = text.toLowerCase().replace(/[^a-z]/g, "").slice(0, LEN);
        const { constraints } = collectConstraints(index);
        const inferred = row.word.length === LEN
            ? WordleSolver.inferColors(row.word, answersFor(constraints))
            : Array(LEN).fill(null);
        for (let i = 0; i < LEN; i++) {
            row.colors[i] = i < row.word.length ? inferred[i] : null;
        }
    }

    function renderGrid() {
        gridEl.replaceChildren();
        let lastFilled = -1;
        rows.forEach((row, r) => { if (row.word) lastFilled = r; });
        rows.forEach((row, r) => {
            const rowEl = document.createElement("div");
            rowEl.className = "grid-row" + (r === active ? " active" : "");
            rowEl.setAttribute("role", "group");
            rowEl.setAttribute("aria-label", `Guess ${r + 1}`);
            for (let c = 0; c < LEN; c++) {
                const tile = document.createElement("button");
                const letter = row.word[c] || "";
                const color = row.colors[c];
                tile.type = "button";
                tile.className = `tile ${color === null ? "unknown" : `c${color}`}` + (r === active && c === Math.min(row.word.length, LEN - 1) ? " cursor" : "");
                tile.dataset.row = r;
                tile.dataset.col = c;
                tile.textContent = letter;
                tile.setAttribute("aria-label", letter
                    ? `Guess ${r + 1}, letter ${c + 1}: ${letter.toUpperCase()}, ${color === null ? "not deduced" : NAMES[color]}. Press to change color.`
                    : `Guess ${r + 1}, letter ${c + 1}: empty`);
                rowEl.appendChild(tile);
            }
            if (r === lastFilled) {
                const remove = document.createElement("button");
                remove.type = "button";
                remove.className = "remove-row";
                remove.dataset.row = r;
                remove.textContent = "\u2715";
                remove.setAttribute("aria-label", `Remove guess ${r + 1}`);
                remove.title = "Remove this row";
                rowEl.appendChild(remove);
            }
            gridEl.appendChild(rowEl);
        });
    }

    gridEl.addEventListener("click", event => {
        const remove = event.target.closest(".remove-row");
        if (remove) {
            rows.splice(+remove.dataset.row, 1);
            if (!rows.length) rows.push(blank());
            active = rows.length - 1;
            update();
            return;
        }
        const tile = event.target.closest(".tile");
        if (!tile) return;
        const r = +tile.dataset.row;
        const c = +tile.dataset.col;
        active = r;
        if (c < rows[r].word.length) {
            const color = rows[r].colors[c];
            rows[r].colors[c] = color === null ? 0 : (color + 1) % 3;
        }
        update();
        kbd.focus({ preventScroll: true });
    });

    kbd.addEventListener("input", () => {
        setWord(active, kbd.value);
        update();
    });

    document.addEventListener("keydown", event => {
        if (event.ctrlKey || event.altKey || event.metaKey || event.isComposing) return;
        const target = event.target;
        if (target === kbd || target.closest("input, textarea, summary, a")) return;
        if (/^[a-z]$/i.test(event.key) || event.key === "Backspace") kbd.focus({ preventScroll: true });
    });

    function enter(word) {
        const last = rows.length - 1;
        const { constraints } = collectConstraints(last);
        rows[last] = { word, colors: WordleSolver.inferColors(word, answersFor(constraints)) };
        active = last;
        update();
        kbd.focus({ preventScroll: true });
    }

    resetBtn.addEventListener("click", () => {
        rows = [blank()];
        active = 0;
        lastKey = null;
        update();
        kbd.focus({ preventScroll: true });
    });

    function update() {
        normalize();
        renderGrid();
        kbd.value = rows[active].word;
        refresh();
    }

    function wordButton(word, className) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = className;
        button.textContent = word;
        button.dataset.word = word;
        return button;
    }

    resultsEl.addEventListener("click", event => {
        const target = event.target.closest("[data-word]");
        if (target) enter(target.dataset.word);
        else if (event.target.closest(".show-more")) appendWords();
    });

    function appendWords() {
        const list = resultsEl.querySelector(".word-list");
        if (!list) return;
        const fragment = document.createDocumentFragment();
        const end = Math.min(shown + 100, candidates.length);
        for (; shown < end; shown++) fragment.appendChild(wordButton(candidates[shown], "word"));
        list.appendChild(fragment);
        const more = resultsEl.querySelector(".show-more");
        more.hidden = shown >= candidates.length;
        more.textContent = `Show more (${candidates.length - shown} remaining)`;
    }

    function group(title, items) {
        const section = document.createElement("section");
        section.className = "group";
        const list = document.createElement("div");
        list.className = "suggestions";
        for (const { word, expectedRemaining } of items) {
            const button = wordButton("", "suggestion");
            button.dataset.word = word;
            const name = document.createElement("span");
            name.className = "sg-word";
            name.textContent = word;
            const left = document.createElement("span");
            left.className = "sg-left";
            left.textContent = `${expectedRemaining.toFixed(1)} left`;
            button.append(name, left);
            list.appendChild(button);
        }
        if (title) {
            const heading = document.createElement("h3");
            heading.textContent = title;
            section.appendChild(heading);
        }
        section.appendChild(list);
        return section;
    }

    async function refresh() {
        const { constraints, issue } = collectConstraints();
        const key = JSON.stringify({ constraints, issue });
        if (key === lastKey) return;
        lastKey = key;
        const current = ++requestId;
        candidates = WORDLE_WORDS.filter(word => WordleSolver.matches(word, constraints));
        shown = 0;
        resultsEl.replaceChildren();
        const n = candidates.length;
        countEl.textContent = `${n} matching word${n === 1 ? "" : "s"}`;
        if (issue) {
            const note = document.createElement("p");
            note.className = "note";
            note.textContent = issue;
            resultsEl.appendChild(note);
        }
        if (!n) {
            const note = document.createElement("p");
            note.className = "note";
            note.textContent = "Nothing in this word list fits. Check the tile colors, or the word may be missing from the dictionary.";
            resultsEl.appendChild(note);
            return;
        }
        const status = document.createElement("p");
        status.className = "note";
        status.textContent = "Calculating suggestions...";
        resultsEl.appendChild(status);

        let best;
        try {
            const validGuesses = WORDLE_WORDS.filter(word => WordleSolver.hardModeValid(word, constraints));
            best = await WordleSolver.rank(validGuesses, candidates, () => requestId === current);
        } catch (error) {
            if (requestId === current) status.textContent = "Could not calculate suggestions.";
            console.error(error);
            return;
        }
        if (requestId !== current) return;
        resultsEl.replaceChildren();
        if (issue) {
            const note = document.createElement("p");
            note.className = "note";
            note.textContent = issue;
            resultsEl.appendChild(note);
        }
        const possible = best.filter(item => item.possible).slice(0, 6);
        resultsEl.appendChild(group("", possible));
        if (n > 2) {
            const explore = best.filter(item => !item.possible).slice(0, 6);
            if (explore.length) resultsEl.appendChild(group("Exploratory", explore));
        }
        const all = document.createElement("details");
        all.className = "all-words";
        all.innerHTML = '<summary>All matching words</summary><div class="word-list"></div><button type="button" class="secondary show-more">Show more</button>';
        resultsEl.appendChild(all);
        appendWords();
    }

    if (typeof WORDLE_WORDS === "undefined" || !WORDLE_WORDS.length) {
        resultsEl.textContent = "The word list could not be loaded. Please reload the page.";
        resetBtn.disabled = true;
        return;
    }
    update();
    kbd.focus({ preventScroll: true });
})();
