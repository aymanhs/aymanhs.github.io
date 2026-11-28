# Wordle Helper

A static, browser-only helper. Enter green letters in their known positions,
yellow letters in the positions where they appeared yellow, and absent letters.
Use a separate yellow row for each previous guess. Letters entered in the
yellow rows must be present, but not in those positions. Select **Find words**
to filter the bundled word list.

Typing a letter in a green or yellow position moves focus to the next position.
Press Space or Tab, or select a box directly, to skip an unknown position. Paste
remains in the selected box; yellow boxes can contain more than one letter when
needed.

The combined inputs do not express exact counts of repeated yellow letters or
gray duplicates. A gray letter also shown green or yellow is not necessarily
absent, so leave it out of the absent field. Check repeated-letter constraints
against the original guesses when reviewing results.

Suggestions include possible answers and exploratory words from the bundled
dictionary, ranked by the average number of possible answers remaining after
the Wordle feedback. Feedback handles duplicate letters by consuming greens
before yellows. Each remaining answer is treated as equally likely. For more
than 300 candidates, rankings use a sample of 300 evenly spaced candidates and
the displayed number left is an estimate; for smaller sets it is exact.
Exploratory words may conflict with the clues and may not be allowed in hard
mode. The dictionary is not Wordle's official list, so some suggested words
may not be accepted.

The bundled five-letter words are filtered from the
[Letterpress English word list](https://github.com/lorenbrichter/Words), which
is dedicated to the public domain under CC0 (see
[WORD-LIST-LICENSE.txt](WORD-LIST-LICENSE.txt)). It is not the official Wordle
word list: it contains uncommon words and may omit or include words Wordle
handles differently. No network request is needed to use the solver.
