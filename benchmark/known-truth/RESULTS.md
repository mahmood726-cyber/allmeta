# Known-truth benchmark: first results (26-27 Dec 2026)

Protocol: `PROTOCOL.md`, committed before any run (62b51fe). allmeta commit benchmarked: 262ccdc. Everything below can be
regenerated from the seeds; commands are at the end. Results that go against allmeta are stated first.

## Verdict against the rules fixed in the protocol
1. **Suggested analysis better than R's defaults: not met.** On 144 cells of few-study and rare-event data, allmeta's suggested
   analysis was in band (coverage 0.93 to 0.97, at most 1% of datasets unanswered) in 57 cells. R's default calls: `rma()` 51,
   `metabin()` common-effect row 65, `metabin()` random-effects row 50. The best arm of all is an R option, `metabin(...,
   method.random.ci = "HK")`: 81. No arm was in band in more than 81 of 144 cells, and in 22 cells none was.
2. **An allmeta engine converging in at least 5% more datasets than R's: not met overall (2.2 points), met in 39 of 324
   conditions.** On the published publication-bias benchmark, allmeta's three-parameter selection model answered all 324,000
   datasets; `metafor::selmodel` as run by the benchmark answered 97.81%, and under 95% in 39 conditions (lowest 42%). The extra
   answers are on the hardest datasets and are not reliably good (median RMSE 0.557 in those 39 conditions), so this is "gives an
   answer where R stops", not "more accurate".
3. **Where both fail** is now a list (below). Two repairs tried tonight made things worse and are reported as failures.

So the honest statement tonight is: **against the truth, allmeta matches R and is not better.** What the benchmark did produce is
a ranked list of faults in allmeta's own defaults that no comparison with R could have shown, because R has the same ones.

## Part 1. Few studies and rare events (144 cells, 500 repetitions each, 72,000 datasets)
Monte Carlo SE of a coverage near 0.95 is 0.010 at 500 repetitions; the protocol's 2,000 is not run yet, so cells near the edge
of the band can still move. Full tables: `binary/RESULTS-tables.md`, per-cell numbers: `binary/results.json`.

| arm | in band (of 144) | lowest coverage | coverage below 0.90 in | above 0.99 in | mean share unanswered |
|---|---|---|---|---|---|
| allmeta suggested analysis | 57 | 0.768 | 21 cells | 3 | 3.8% |
| R `rma()` default (REML, Wald, 0.5 added) | 51 | 0.774 | 17 | 18 | 0.5% |
| R `rma(test="knha")` | 54 | 0.388 | 35 | 0 | 0.5% |
| R `metabin()` common-effect row | 65 | 0.534 | 49 | 2 | 0.5% |
| R `metabin()` random-effects row | 50 | 0.820 | 13 | 14 | 0.5% |
| R `metabin(method.random.ci="HK")` | 81 | 0.828 | 10 | 0 | 0.5% |
| Mantel-Haenszel, no correction | 47 | 0.534 | 50 | 3 | 3.8% |
| Peto | 46 | 0.494 | 60 | 0 | 0.5% |
| mixed models (UM.FS / UM.RS / CM.AL / CM.EL) | 54 / 57 / 39 / 55 | 0.766 to 0.798 | 23 to 32 | 3 to 6 | 4.9% to 5.8% |
| beta-binomial | 41 | 0.850 | 4 | 23 | 3.8% |
| exact conditional (optimal CD) | 43 | 0.532 | 50 | 1 | 3.8% |
| Bayesian half-normal(0.5) | 32 | 0.790 | 5 | 41 | 0.5% |

The R arms in this table are the allmeta engine of the same method, or (for `metabin`) a JavaScript copy of its defaults,
because real R was run on the first 100 repetitions of every cell only (14,400 datasets, metafor 4.8-0, meta 8.3-0, R 4.5.1 in
WebAssembly). On those, no estimate or interval end differed from real R by more than 0.001 (largest 0.0002; about 200 of 14,300
differ by more than 0.00001, all REML stopping tolerance). Two caveats: `rma()` stopped without an answer on 80 datasets that the
engine answered (REML did not converge), and `metabin()` on 58 that the copy answered, so the R rows are slightly kind to R.

### Faults this shows in allmeta (none is visible in an R comparison)
- **Double-zero studies are kept by the main engine path, as in metafor.** With 20 studies, control risk 0.5%, 1:3 allocation
  and no true effect, REML with Hartung-Knapp covered 0.388 (bias -0.46); the same analysis with double-zero studies left out
  (meta's rule) covered 0.84; Mantel-Haenszel covered 0.97.
- **The suggested analysis switches to Mantel-Haenszel when a quarter of studies have an empty cell, whatever the heterogeneity.**
  At control risk 0.5% and between-study SD 0.7 it was in band in 1 of 16 cells.
- **Mantel-Haenszel without correction gives no answer when every event is in one arm**: 3.8% of datasets overall, about 11% at
  control risk 0.5%, where `metabin` answers.
- **The Bayesian half-normal(0.5) interval is too wide in most cells** (coverage above 0.99 in 41 of 144) and too narrow when
  the true SD is 1 or more (hard cases below).

### Cells where nothing is in band (22 of 144)
All 12 cells with 3 studies and control risk 0.5% (too many unanswerable datasets for every method), and cells 29, 30, 37, 43,
44, 46, 48, 65, 71, 72 (3 or 5 studies at 2% to 10% risk, mostly with heterogeneity). Listed in `binary/RESULTS-tables.md`.

### Repairs tried (both failed)
Mixed-model estimate with a t(k-1) interval, falling back to meta's Hartung-Knapp: in band in 38 of 144 (too wide: coverage
above 0.99 in 34 cells). The wider of that and Hartung-Knapp: 40. Neither is kept. `binary/rule-v2.cjs`.

## Part 2. Model-proposed hard cases (36 conditions, frozen before running, 500 repetitions each)
Each model was given the same prompt and no results (`adversarial/PROMPT.md`); Claude's set was written after a preliminary
table had been seen, the other two blind.

| proposer | conditions | predicted failure happened as named |
|---|---|---|
| Claude Fable 5.2 | 12 | 7 |
| GPT (gpt-6-astra, via Codex) | 12 | 12 |
| Gemini (agy set to Gemini Neon XHigh) | 12 | 12 |

Every method failed on at least 16 of the 36 (coverage below 0.90 or above 0.99, absolute bias above 0.1, or more than 5%
unanswered). Fewest failures: `metabin` with Hartung-Knapp 16, allmeta suggested 19, `rma(test="knha")` 19; most: CM.AL 30,
`metabin` common-effect 26. In 6 conditions (1009, 1017, 1018, 1023, 1027, 1033) no method was sound. Full table:
`adversarial/RESULTS-adversarial.md`. Caveat: in the three "effect drifts with study size" conditions the precision-weighted
mean and the plain mean of the study effects differ by construction, so a weighted method "fails" by definition of the target.
The other models found failures faster and more reliably than I did; that part of the idea works.

## Part 3. Publication bias: allmeta on the published benchmark's own datasets
PublicationBiasBenchmark 0.5.0 (Bartoš, Pawel, Siepe, Čala; GPL-3), data release 2026.3 (doi 10.5281/zenodo.25010084):
`no_bias` (8 conditions) and `Stanley2017` (324 conditions), 1,000 datasets each, 332,000 in all, with the R results stored in
the release. Tables: `pubbias/RESULTS-tables.md`.

| method | same answer as R (within 0.0001) | allmeta answered | R answered | conditions in band, allmeta / R (of 324) |
|---|---|---|---|---|
| random effects, REML, Hartung-Knapp | 322,467 of 324,000 (one differs by more than 0.01) | 100% | 100% | 112 / 112 |
| unrestricted weighted least squares | 324,000 of 324,000 | 100% | 100% | (same) |
| trim-and-fill | 323,576 of 323,973 | 100% | 99.99% | 37 / 35 (allmeta's engine has no Hartung-Knapp option, so its interval differs) |
| three-parameter selection model | 305,426 of 316,903 | 100% | 97.81% | 174 / 183 |

Where the two selection-model answers differ by more than 0.0001 (11,477 datasets) allmeta was nearer the truth in 6,268 and R
in 5,209. R's coverage is in band in 9 more conditions, but R's figure leaves out the datasets it could not fit.
Not run yet: Andrews-Kasy, PET-PEESE, Copas; the Carter2019, Bom2019 and Alinaghi2018 sets (17 GB).

## What is new compared with published work
Simulation comparisons of these methods exist (listed in the protocol). What was not found in a search on 26 Dec 2026: programs
scored as shipped, defaults and failures included, on the same datasets; a browser tool scored on the living benchmark's
datasets; and conditions proposed by language models with the simulation as judge. No "first" is claimed.

## Deviations from the protocol
500 repetitions per cell instead of 2,000 (time); real R on 100 repetitions per cell instead of 500; `rma.glmm` in real R and
`gmeta-exact.js` not run; bias part ran four of the seven engines named. Each is a reduction, none a change of rule.

## Reproduce
```
cd benchmark/known-truth/binary
node run.cjs --from 1 --to 500 --worker 0 --of 1 --out OUT                # engines, 144 cells (about 1 core-hour)
node run.cjs --from 1 --to 500 --out OUT --only emu_metabin_common,emu_metabin_random,emu_metabin_random_hk
python3 -m http.server 8141 (repository root) ; NODE_PATH=<playwright> node r-run.cjs --from 1 --to 100 --out OUTR
node summarise.cjs --js OUT --r OUTR --dir .
node run.cjs --from 1 --to 500 --out ADV --conditions ../adversarial/conditions.json ; node ../adversarial/score.cjs ADV
cd ../pubbias ; node run.cjs --dgm Stanley2017 --dir <unzipped release files> --out results-Stanley2017.json ; node summarise.cjs results-*.json
```

## Repair of the suggested analysis, tested on fresh data (27 Dec 2026)

The rule and the test were written into PROTOCOL.md before the test was run. Result: **the repair improves the suggested analysis and does not pass the bar set beforehand.** In band in 68 of 144 settings (before 60; rma() default 47; metabin common 57, random 49) and 29 of 48 new settings (before 19; R defaults 16, 27, 20). Coverage under 0.90 in 7 settings (before 21) and in none of the new ones (before 10). It fails because its lowest coverage on the first set (0.816) is not above metabin's random default (0.819), and because on the new settings it leads metabin's common-effect default by 2 settings where 4 were required. Full tables and the reasons: `binary/RESULTS-fresh.md`.

## Second and last repair (27 Dec 2026): passed on the first set, missed on new settings; stopped

Rule and test fixed in PROTOCOL.md before the run. The second repair (also shows the one study left when only one has an event, and adds an arm-size-based amount to empty cells) is in band in 99 of the 144 first settings (R's defaults 47 to 58, R's Hartung-Knapp option 88) and in 27 of 48 further settings (R's defaults 18 to 29, the option 25). It fails on the further settings: with 1:4 allocation its estimate is biased and coverage falls to 0.75 at 25 studies, where the analysis before any repair (Mantel-Haenszel as main) covers correctly but leaves up to 11% of datasets unanswered. No third rule is tried. Tables, reasons, what would be needed and all rounds: `binary/RESULTS-last.md`.
