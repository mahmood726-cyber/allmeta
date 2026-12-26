# Typed numbers against the paper's text: benchmark

**Question.** If a number was copied correctly, does `shared/source-check.js` find it? If it was mistyped, does it say so and name the right one? Compared with searching the page for the typed characters (Ctrl+F).

**Data.** 335 abstracts from Crossref (`dois.txt`; the texts are not stored here, `fetch.cjs` downloads them): those among 3,747 returned by four general trial searches that hold a ratio with its 95% interval or an "x of y" count matched by patterns written separately from the tool. Split in two by a hash of the DOI. Each number is checked as copied, then with one random typing slip.

**Result, test half**

| | Ratio with limits (119 abstracts, 357 numbers) | Count of total (64 abstracts, 128 numbers) |
|---|---|---|
| Correct number accepted: tool | 100% | 98.4% |
| Correct number found: Ctrl+F | 96.9% | 99.2% |
| Mistyped number caught: tool | **99.4%** | **96.9%** |
| Mistyped number caught: Ctrl+F | 83.8% | 64.8% |
| Tool names the right number | 84.6% | 75.8% |
| Tool names a different number | 4.5% | 12.5% |

"Caught" means not accepted: reported missing, or present only apart from the numbers it belongs with. Ctrl+F misses slips because 41 is also inside 141 or 0.41.

**Later changes.** A minus sign that the text prints and the typed number lacks is now reported, and "12 150" with an ordinary space is read both as one number and as two table cells. Five development abstracts dropped out (330 of the 335 are used): there the pattern had copied a mean difference without its minus sign as if it were a ratio. The test half gave the same figures before and after. Then the reading of dashes, decimal commas, powers, ranges of percentages, times, doses and P values was corrected against hand-written phrases, not against these abstracts; the table shows that version (before it: 96.1%, 84.0%, 70.3% and 14.8% where the table has 96.9%, 84.6%, 75.8% and 12.5%).

**Limits.** One change was made after the test half had been seen: a correct number is no longer held against a mistyped partner. It lowered the test figures slightly; the table shows the version in the page. Abstracts written in the usual way were chosen by the patterns, so 100% is not to be expected on every paper; means with SDs, correlations and pasted tables were not benchmarked. The suggested number is a guess and is wrong up to one time in seven when one is given for a count. The tool cannot tell whether a sentence is about the right outcome or group.

Rerun: `node fetch.cjs abstracts.json && node run.cjs abstracts.json`.
