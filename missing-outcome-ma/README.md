# Missing outcome data (missing-outcome-ma)

Sensitivity analysis for missing binary outcome data in a two-arm meta-analysis. The page
implements `metasens::metamiss` (R), with the validation scope and differences below:
informative missingness odds ratios (Higgins, White and Wood 2008), the fixed strategies that are special cases of it (missing = no event, missing =
event, risk of the control arm, risk of the experimental arm, risk of the own arm, best case,
worst case) and Gamble-Hollis uncertainty intervals (2005). Trial effects are pooled by inverse
variance, common and random effects.

- Engine: `shared/missing-outcome.js` (`AlmMissingOutcome`), pooling through `shared/ma-core.js`.
- Input: `study, events_e, observed_e, missing_e, events_c, observed_c, missing_c`
  ("observed" = participants with an outcome).
- Output: detailed result for one assumption, all assumptions side by side (table and plot),
  a 5 x 5 grid of IMOR values, trial-level effects; CSV, R script (metasens) and JSON downloads.

## Checked against R

`validate/metamiss-reference.R` runs metasens 1.5-3 with meta 8.3-0 on five data sets
(`dat.linde2015` from metadat, the two trials in the metasens manual, a 17-trial test set, an
edge set with zero cells, a set with no missing data), three summary measures, every strategy,
four between-trial variance estimators, Hartung-Knapp and three confidence levels: 255 runs,
saved in `validate/metamiss-reference.json`.

- `hub/shared/tests/unit/missing-outcome-metamiss.test.mjs`: 2,549 finite trial results are
  compared with R. Tests allow 1e-12 for trial results and 1e-11
  for common-effect results, relaxed to 1e-6 for missing = event, best case and worst case,
  where R replaces an infinite IMOR by 1e8 and the page uses the exact limit. Random-effects
  tests allow 5e-4 because of R's iterative stopping tolerance (the test checks that the
  page's REML tau2 is the exact root of the restricted score). These are scaled errors:
  `abs(page - R) / max(1, abs(R))`.
- `hub/shared/tests/unit/missing-outcome-review.test.mjs`: regression checks for double-zero
  OR/RR trials in available-case and Gamble-Hollis analyses (excluded, as in R), double-all-event
  OR trials (excluded), and double-zero RD trials (retained). The original 255-run fixture
  does not cover double-zero trials. Also checks CSV export of strategies with no estimable
  trials and line-specific refusal of characters after a closing CSV quote.
- `hub/shared/tests/unit/missing-outcome-boundaries.test.mjs`: double-all-event RR trials
  are retained in available-case and Gamble-Hollis analyses, with metabin's special variance
  rule; zero-Q analyses with multiple trials report I2 = 0, including exports. Boundary
  reference values were checked with meta 8.5.0 / metasens 1.5.3; the original 255-run fixture
  does not cover double-all-event trials.
- `hub/shared/tests/missing-outcome-ma.spec.mjs`: the same numbers in the browser, refusals,
  decimal commas, stale results, downloads, accessible names.
- `hub/shared/tests/missing-outcome-ma-a11y.spec.mjs`: axe-core WCAG 2.1 AA scan.

## Differences from metasens (shown on the page when they apply)

1. For IMOR and its fixed strategies, in a trial with a zero cell metasens uses
   p = (events + 0.5) / (n + 0.5). For odds ratios, an arm in which
   everyone had the event then has p = 1; metasens returns NaN and drops the trial without a
   message. The page lists the trial as not estimable, and offers the standard correction
   (events + 0.5) / (n + 1), which keeps it.
2. metasens replaces an infinite IMOR by 1e8; the page uses the exact limit.
3. For "risk of the experimental arm" with everyone in that arm having the event, metasens
   divides by zero and returns NaN although the limit exists; the page reports the limit.

## Not covered

Uncertainty about the IMOR itself (White, Higgins and Wood 2008), continuous outcomes
(informative missingness difference or ratio of means), more than two arms.

Series plan: bundle B1 (pairwise).

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** standalone (no `ma-studies` bus integration).
- **Purpose:** IMOR, best/worst case and Gamble-Hollis sensitivity analysis (metasens metamiss).

## Reproducibility

- The R script and the saved R results this page is checked against are in `validate/`; the tests that compare the page with them are listed above.
- **Download R script** writes a metasens comparison using the entered data and assumptions. It does not reproduce the page's standard zero-cell correction: it uses the metasens correction, so trial counts and pooled results can differ. The script warns when standard correction was selected. Infinite-IMOR limits and the other differences above also apply; exact equality is not promised. CSV and JSON contain the page results.
- This section was edited by hand: the page has no "Cite as" or "Verify in R" button.

<!-- ALM-AUTO-README-END -->
