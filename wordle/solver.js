(function (root) {
    "use strict";

    function matches(answer, clues) {
        return clues.green.every((letter, i) => !letter || answer[i] === letter) &&
            clues.yellowPositions.every((letters, i) =>
                [...letters].every(letter => answer.includes(letter) && answer[i] !== letter)
            ) &&
            [...clues.absent].every(letter => !answer.includes(letter));
    }

    function encode(word) {
        return Array.from(word, letter => letter.charCodeAt(0) - 97);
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

    root.WordleSolver = { matches, rank, pattern: (answer, guess) => pattern(encode(answer), encode(guess), new Int8Array(26)) };
})(typeof globalThis !== "undefined" ? globalThis : window);
