(function (root) {
    "use strict";

    function encode(word) {
        return Array.from(word, letter => letter.charCodeAt(0) - 97);
    }

    function encodeColors(colors) {
        return colors.reduce((code, color) => code * 3 + color, 0);
    }

    // constraints: [{ guess, code }], code from encodeColors (0 gray, 1 yellow, 2 green).
    // An answer is consistent when it would have produced exactly that feedback.
    function matches(answer, constraints) {
        const encoded = encode(answer);
        const counts = new Int8Array(26);
        return constraints.every(({ guess, code }) => pattern(encoded, encode(guess), counts) === code);
    }

    function pattern(answer, guess, counts) {
        counts.fill(0);
        let code = 0;
        const colors = [0, 0, 0, 0, 0];
        for (let i = 0; i < 5; i++) {
            if (answer[i] === guess[i]) colors[i] = 2;
            else counts[answer[i]]++;
        }
        for (let i = 0; i < 5; i++) {
            if (!colors[i] && counts[guess[i]] > 0) {
                colors[i] = 1;
                counts[guess[i]]--;
            }
            code = code * 3 + colors[i];
        }
        return code;
    }

    function decodeColors(code) {
        const colors = Array(5);
        for (let i = 4; i >= 0; i--) {
            colors[i] = code % 3;
            code = Math.floor(code / 3);
        }
        return colors;
    }

    function hardModeValid(guess, constraints) {
        const required = new Int8Array(26);
        const letters = encode(guess);
        const counts = new Int8Array(26);
        for (const letter of letters) counts[letter]++;

        for (const { guess: previousGuess, code } of constraints) {
            const previousLetters = encode(previousGuess);
            const colors = decodeColors(code);
            const rowRequired = new Int8Array(26);
            for (let i = 0; i < 5; i++) {
                if (colors[i] === 2) {
                    if (letters[i] !== previousLetters[i]) return false;
                    rowRequired[previousLetters[i]]++;
                } else if (colors[i] === 1) {
                    if (letters[i] === previousLetters[i]) return false;
                    rowRequired[previousLetters[i]]++;
                }
            }
            for (let i = 0; i < 26; i++) required[i] = Math.max(required[i], rowRequired[i]);
        }
        return required.every((count, letter) => counts[letter] >= count);
    }

    function inferColors(guess, candidates) {
        if (guess.length !== 5 || !candidates.length) return Array(5).fill(null);
        const encodedGuess = encode(guess);
        const counts = new Int8Array(26);
        const inferred = decodeColors(pattern(encode(candidates[0]), encodedGuess, counts));
        for (let i = 1; i < candidates.length; i++) {
            const colors = decodeColors(pattern(encode(candidates[i]), encodedGuess, counts));
            for (let j = 0; j < 5; j++) {
                if (inferred[j] !== null && inferred[j] !== colors[j]) inferred[j] = null;
            }
        }
        return inferred;
    }

    function score(guess, answers, counts, buckets) {
        buckets.fill(0);
        for (const answer of answers) buckets[pattern(answer, guess, counts)]++;
        let sum = 0;
        for (const size of buckets) sum += size * size;
        return sum;
    }

    // Sample evenly across the sorted candidates for large sets; yield between batches.
    async function rank(guesses, candidates, isCurrent = () => true) {
        if (!candidates.length) return [];
        const sampleSize = Math.min(candidates.length, 300);
        const answers = Array.from({ length: sampleSize }, (_, i) =>
            encode(candidates[Math.floor((i + 0.5) * candidates.length / sampleSize)])
        );
        const possible = new Set(candidates);
        const counts = new Int8Array(26);
        const buckets = new Uint32Array(243);
        const ranked = [];
        for (let i = 0; i < guesses.length; i++) {
            if (i % 100 === 0) {
                await new Promise(resolve => setTimeout(resolve, 0));
                if (!isCurrent()) return [];
            }
            const word = guesses[i];
            const sum = score(encode(word), answers, counts, buckets);
            const expectedRemaining = sampleSize === candidates.length ? sum / sampleSize :
                1 + (candidates.length - 1) * (sum - sampleSize) / (sampleSize * (sampleSize - 1));
            ranked.push({
                word,
                possible: possible.has(word),
                expectedRemaining
            });
        }
        return ranked.sort((a, b) =>
            a.expectedRemaining - b.expectedRemaining ||
            Number(b.possible) - Number(a.possible) ||
            a.word.localeCompare(b.word)
        );
    }

    root.WordleSolver = {
        matches,
        encodeColors,
        hardModeValid,
        inferColors,
        rank,
        pattern: (answer, guess) => pattern(encode(answer), encode(guess), new Int8Array(26))
    };
})(typeof globalThis !== "undefined" ? globalThis : window);
