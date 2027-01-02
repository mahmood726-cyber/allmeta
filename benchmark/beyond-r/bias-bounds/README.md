# Cross-design interval under stated bias limits: benchmark

`PROTOCOL.md` was fixed before any result was seen. `RESULTS-tables.md` and `results.json` are written by `node benchmark/beyond-r/bias-bounds/run.mjs` (about 5 minutes, no packages).

## Reading the results (written after seeing them)

- **Coverage holds when the limits hold.** With observational bias up to the stated limit of 0.2 and tau no larger than the value given (scenarios A to D, F, G), the interval covered the truth in 94.9% to 97.5% of reviews. In the same scenarios the naive REML pool covered 16.6% to 95.9%, and the page's power prior (alpha 0.5) fell to 48.5%.
- **It is shorter than using the trials alone, but only as much as the limit allows.** Mean length relative to trials alone: 0.54 at a limit of 0.05, 0.71 at 0.1, 0.90 at 0.2, 0.97 at 0.4.
- **Choosing the weights matters.** With the published fixed-effect weights the interval at a limit of 0.2 is 1.23 times as long as trials alone; with chosen weights it is 0.90.
- **It fails when its assumptions fail.** With a true bias of 0.3 against a limit of 0.2, coverage was 92.0%. With a true tau of 0.2 against a value of 0.1, it was 88.6%.
- **The model check has little power against a shared bias.** It rejected the broken limit of scenario E in 0.1% of reviews. A pass does not show that the limits are right.
- **With no bias at all, the naive pool is better:** much shorter intervals and a smaller RMSE.

## Prior work

The bounded-bias model, the critical value and the Q check are from Zou and Ding, arXiv 2610.32183v2. Their R package BAmeta 0.2.0 (GitHub) uses fixed-effect weights and one limit for all studies. Bias limits were not found in metafor 5.2.1 or meta 8.5.0. The R script exported by the page repeats the fit in base R.
