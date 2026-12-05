# Wordle Helper

A static, browser-only helper. Type each guess into the grid, then tap tiles to
match the colors Wordle showed (gray, yellow, green, back to gray). Results update
as soon as a row has five letters; shorter rows are ignored.

Candidates are filtered by replaying each guess against every word and requiring
the identical color pattern, so repeated letters and gray duplicates are handled
exactly. Colors shared by every remaining answer are deduced automatically;
uncertain tiles remain unmarked until you enter their feedback. Guesses follow
hard mode: greens stay in place and yellow letters must move elsewhere. Tap any
tile to change its color, including in earlier rows. "Remove last row" undoes a
guess; "Reset" clears everything.

Suggestions include possible answers and exploratory words from the bundled
dictionary, ranked by the average number of possible answers remaining after
the Wordle feedback. Feedback handles duplicate letters by consuming greens
before yellows. Each remaining answer is treated as equally likely. For more
than 300 candidates, rankings use a sample of 300 evenly spaced candidates and
the displayed number left is an estimate; for smaller sets it is exact.
The dictionary is not Wordle's official list, so some suggested words
may not be accepted.

The bundled five-letter words are filtered from the
[Letterpress English word list](https://github.com/lorenbrichter/Words), which
is dedicated to the public domain under CC0 (see
[WORD-LIST-LICENSE.txt](WORD-LIST-LICENSE.txt)). It is not the official Wordle
word list: it contains uncommon words and may omit or include words Wordle
handles differently. No network request is needed to use the solver.
