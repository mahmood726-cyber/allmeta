# Risk-of-bias round 3: choices fixed before scoring the held-out data

Written 23 Dec 2026 and committed before any method (page rules, RobotReviewer, learned model, LLM) was scored on `nc_held`,
`rb2` or, for RobotReviewer and the learned model, `ctest`/`rr99`. Page-rule scores on `ctest` and `rr99` were already known
from earlier rounds, so those two sets are secondary.

## Data (built by `build_sets.py`)
| Set | Source | Role |
|---|---|---|
| ctrain | RoBBR Cochrane train, minus papers that also occur in a test set | development |
| nc_dev | RoBBR Non-Cochrane test, papers with even sha256("b9r3\|"+doi) | development |
| nc_held | the other half of the same file, split by paper | **primary held-out** |
| ctest | RoBBR Cochrane test, 6 canonical domains | secondary (seen by the page rules in earlier rounds) |
| rr99 | RoBBR RobotReviewer subset (part of ctest) | check of our RobotReviewer run against its published score |
| rb2 | ROBoto2, manual RoB 2 assessments with paper text | external RoB 2 check, page `suggestRoB2` |

Records whose bias name does not map to one of the 6 canonical domains are not scored; their number is reported.

## Metrics
Binary low vs not-low (high/unclear), "low" as the positive class: accuracy, kappa, sensitivity, specificity, macro-F1, per
domain and as the unweighted mean over domains. 3-level accuracy and kappa where the method gives 3 levels (RobotReviewer does
not). 95% percentile intervals from 2000 bootstrap resamples of **papers**, seed 20261223. Method comparisons are paired
(same resamples). **Win/lose** = the paired 95% interval of the macro-F1 difference excludes zero; otherwise **tie**, meaning
not separated, not equivalent.

## RobotReviewer as run
Released linear bias model, decision threshold 0 as released. The primary splitter is the spaCy parser; a rule-based splitter is
a sensitivity check on `rr99`.

## Learned candidate and shipping rule
* One family only: per-domain L2 logistic regression on binary uni/bigrams of domain-vocabulary sentences, optionally with the
  rule engine's cue votes. Grid: features {votes, ngrams, ngrams+votes} x C {0.03, 0.1, 0.3, 1}; vocabulary = 1000 n-grams with the
  highest chi-squared inside each training fold. 5-fold paper-grouped CV on ctrain + nc_dev; the grid point with the highest
  out-of-fold macro-F1 is taken; the threshold for a fold comes from the other folds.
* A domain is **nominated** only if the development out-of-fold gain over the rules has a paired 95% interval above zero.
* A nominated domain **ships** only if, on nc_held, the paired interval at level 1 - 0.05/m (m = nominated domains) is above
  zero, **and** the point difference on ctest is not negative. No other domain changes, whatever the test shows.
* In the page, "low" comes from the model; otherwise "high" if the rules' winning cue is a high cue, else "unclear".

## Local LLM baseline (optional mode, never default)
If memory allows: Qwen2.5-3B-Instruct, Q4_K_M, llama.cpp, 2 threads, temperature 0, seed 1, one fixed prompt with the domain
question and at most 12 retrieved sentences. 120 nc_held records, 20 per domain, drawn with seed 20261223. Unparseable
answers count as "unclear" and their number is reported. The page is scored on the same 120 records.
