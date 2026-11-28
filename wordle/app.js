(function () {
    "use strict";

    const form = document.getElementById("clue-form");
    const error = document.getElementById("form-error");
    const results = document.getElementById("results");
    const greenInputs = Array.from(document.querySelectorAll(".green-input"));
    const yellowRows = document.getElementById("yellow-rows");
    const absentLetters = document.getElementById("absent-letters");
    let candidates = [];
    let shown = 0;
    let requestId = 0;

    for (let rowNumber = 1; rowNumber <= 3; rowNumber++) {
        const row = document.createElement("div");
        row.className = "yellow-row";
        const label = document.createElement("span");
        label.className = "yellow-row-label";
        label.textContent = rowNumber;
        label.setAttribute("aria-hidden", "true");
        row.appendChild(label);
        for (let position = 1; position <= 5; position++) {
            const input = document.createElement("input");
            input.className = "yellow-position";
            input.setAttribute("aria-label", `Yellow guess ${rowNumber}, position ${position}`);
            input.setAttribute("autocomplete", "off");
            input.setAttribute("autocapitalize", "characters");
            input.setAttribute("spellcheck", "false");
            row.appendChild(input);
        }
        yellowRows.appendChild(row);
    }
    const yellowInputs = Array.from(yellowRows.querySelectorAll(".yellow-position"));
    const positionInputs = [...greenInputs, ...yellowInputs, absentLetters];

    for (const [index, input] of positionInputs.slice(0, -1).entries()) {
        input.addEventListener("keydown", event => {
            if (event.key === " " && !event.isComposing && !event.ctrlKey && !event.altKey && !event.metaKey) {
                event.preventDefault();
                positionInputs[index + 1].focus();
            }
        });
        input.addEventListener("input", event => {
            if (!event.isComposing && event.inputType === "insertText" && /^[a-z]$/i.test(event.data || "")) {
                positionInputs[index + 1].focus();
            }
        });
        input.addEventListener("compositionend", event => {
            if (/^[a-z]$/i.test(event.data)) positionInputs[index + 1].focus();
        });
    }

    function markDirty() {
        requestId++;
        error.textContent = "";
        results.textContent = "Clues changed. Select Find words.";
    }

    function appendWords() {
        const list = results.querySelector(".word-list");
        const fragment = document.createDocumentFragment();
        const end = Math.min(shown + 100, candidates.length);
        for (; shown < end; shown++) {
            const word = document.createElement("span");
            word.className = "word";
            word.textContent = candidates[shown];
            fragment.appendChild(word);
        }
        list.appendChild(fragment);
        const button = results.querySelector(".show-more");
        button.hidden = shown >= candidates.length;
        button.textContent = `Show more (${candidates.length - shown} remaining)`;
    }

    async function showResults(clues) {
        const currentRequest = ++requestId;
        candidates = WORDLE_WORDS.filter(word => WordleSolver.matches(word, clues));
        shown = 0;
        results.replaceChildren();
        const count = document.createElement("p");
        count.className = "result-count";
        count.textContent = candidates.length.toLocaleString();
        const label = document.createElement("p");
        label.className = "result-label";
        label.textContent = candidates.length === 1 ? "possible word" : "possible words";
        results.append(count, label);
        if (!candidates.length) {
            const message = document.createElement("p");
            message.className = "result-note";
            message.textContent = "No matches in this word list. Check your clues and positions, or try another dictionary.";
            results.appendChild(message);
            return;
        }
        const block = document.createElement("div");
        block.className = "result-block";
        block.innerHTML = '<h3>Best guesses</h3><p class="ranking-status">Calculating...</p><div class="suggestions"></div><p class="result-note"></p>';
        results.appendChild(block);
        const wordsBlock = document.createElement("div");
        wordsBlock.className = "result-block";
        wordsBlock.innerHTML = '<h3>All possible words</h3><div class="word-list"></div><button type="button" class="secondary show-more">Show more</button>';
        results.appendChild(wordsBlock);
        wordsBlock.querySelector(".show-more").addEventListener("click", appendWords);
        appendWords();
        let best;
        try {
            best = await WordleSolver.rank(WORDLE_WORDS, candidates, () => requestId === currentRequest);
        } catch (rankingError) {
            if (requestId === currentRequest) block.querySelector(".ranking-status").textContent = "Could not calculate suggestions. Try again.";
            console.error("Could not calculate suggestions:", rankingError);
            return;
        }
        if (requestId !== currentRequest) return;
        block.querySelector(".ranking-status").remove();
        for (const { word, possible, expectedRemaining } of best.slice(0, 8)) {
            const item = document.createElement("span");
            item.className = `suggestion ${possible ? "possible" : "explore"}`;
            item.textContent = `${word} · ${possible ? "possible answer" : "exploratory"} · ${expectedRemaining.toFixed(1)} left`;
            block.querySelector(".suggestions").appendChild(item);
        }
        block.querySelector(".result-note").textContent =
            `Average answers left${candidates.length > 300 ? " (sampled estimate)" : ""}. Exploratory guesses may not work in hard mode.`;
    }

    form.addEventListener("input", markDirty);
    form.addEventListener("reset", () => {
        error.textContent = "";
        showResults({ green: ["", "", "", "", ""], yellowPositions: ["", "", "", "", ""], absent: "" });
    });
    form.addEventListener("submit", event => {
        event.preventDefault();
        const inputs = [...greenInputs, ...yellowInputs, absentLetters];
        for (const input of inputs) {
            if (!/^[a-z\s,]*$/i.test(input.value)) {
                error.textContent = "Use letters, spaces, and commas only.";
                input.focus();
                return;
            }
        }
        const letters = input => input.value.toLowerCase().replace(/[\s,]/g, "");
        const clues = {
            green: greenInputs.map(letters),
            yellowPositions: Array.from({ length: 5 }, (_, position) =>
                Array.from(yellowRows.children, row => letters(row.querySelectorAll("input")[position])).join("")
            ),
            absent: letters(absentLetters)
        };
        const known = clues.green.join("") + clues.yellowPositions.join("");
        const overlap = [...new Set(clues.absent)].filter(letter => known.includes(letter));
        if (overlap.length) {
            error.textContent = `${overlap.join(", ").toUpperCase()} appears in both known and absent letters. Remove it from absent letters; a gray duplicate doesn't mean the letter is absent.`;
            absentLetters.focus();
            return;
        }
        error.textContent = "";
        showResults(clues);
    });

    if (typeof WORDLE_WORDS === "undefined" || !WORDLE_WORDS.length) {
        results.textContent = "The word list could not be loaded. Please reload the page.";
        form.querySelector(".primary").disabled = true;
        document.getElementById("reset").disabled = true;
        return;
    }
    showResults({ green: ["", "", "", "", ""], yellowPositions: ["", "", "", "", ""], absent: "" });
})();
