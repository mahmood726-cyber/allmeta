# K-M IPD Reconstructor

Reconstructs individual participant data from published Kaplan-Meier curves using the Guyot algorithm for survival meta-analysis.

## What it reports, and how it is checked against R

- **Reconstructed IPD** (default Guyot method): equal to R `IPDfromKM` 0.1.10 `preprocess()` + `getIPD()` row by row
  (times within 1e-9) on IPDfromKM's own examples, fixtures and random configurations (`tests/guyot_parity.test.cjs`).
- **N, events, median and its 95% CI**: as `survival::survfit` prints them (log CI, Greenwood variance;
  `tests/b5_median_ci.test.cjs`). "Check this reconstruction in R" re-runs all of it in R and ends `MATCH n/n`.
- **Two arms** (Set as arm 1 / arm 2): what `IPDfromKM::survreport(arms = 2)` reports, Cox HR of arm 2 vs arm 1
  (`coxph`, Efron ties) with 95% CI, log HR (SE), Wald p, the coxph score test, and the `survdiff` log-rank test, equal
  to R to about 1e-13 (`km-compare.js`, MIT; `tests/b5_two_arm.test.cjs`).
- **RMST difference** (arm 2 minus arm 1): choose a horizon no later than either arm's last observation.
  Reports arm RMSTs and standard errors, the usual normal 95% interval, and a complementary log-log/MOVER
  small-sample interval. Chen et al. (2025, doi:10.1186/s12874-025-02563-9) give tests; the difference interval
  is this page's combination. It is not guaranteed to improve coverage. Both intervals omit reconstruction
  uncertainty and are withheld if either arm has zero estimated variance. The separate downloaded R script
  checks the results with `survival` and additionally `survRM2` when installed. The 120 simulated fixtures in
  `tests/fixtures/rmst-difference/` retain the draft's survRM2 1.0.5 references; `reference.R` regenerates them
  when run from that fixture folder. For an offline live R check from the repository root, run
  `node km-reconstructor/tests/rmst_r_check.cjs .repair-rmst-check.R`, then `Rscript .repair-rmst-check.R`.
- Inputs are read as R users read them (decimal point, or `;` / tab with a decimal comma); a line that is not two
  numbers, an at-risk count that is negative, not whole or rising, a cohort of 0, or a reported total of events outside
  0..cohort is refused with a message rather than reconstructed.

- **How accurate it is** (simulation, `benchmark/beyond-r/km-reconstruction/`): the page shows the typical error of the hazard ratio, median and event count for your input regime. With only a starting N and a reported total, the optional *Match the reported total events* makes the event count equal the total (benchmark: error 30 -> 0.3 events); it differs from plain IPDfromKM and the R script then uses the matching `tot.events`.
- **Cautions next to the result**: inputs on which IPDfromKM 0.1.10 itself misleads are reproduced as IPDfromKM gives
  them and stated under the plot: an at-risk table that does not start at time 0, a reported total of events the
  reconstruction does not reach, a large final fall discarded by the clean-up of digitised points, and unevenly spaced
  at-risk times with the curve running past the last one (`tests/rbug_surv_cautions.test.cjs`).

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/km-reconstructor/

## Licence

This page is MIT, like the rest of Ahmadmeta, **except** its default Guyot reconstruction,
[`shared/km-guyot-v1.js`](../shared/km-guyot-v1.js). That file is a line-by-line JavaScript
translation of `preprocess()` and `getIPD()` from the R package
[IPDfromKM](https://CRAN.R-project.org/package=IPDfromKM) 0.1.10 (Na Liu, J. Jack Lee, Yanhong Zhou),
which is licensed GPL-2, so the translation is licensed under the GNU General Public License
version 2 ([`shared/LICENSE-GPL-2.0-km-guyot`](../shared/LICENSE-GPL-2.0-km-guyot)). It is served
unminified, so the file a browser runs is its complete source. See also [`NOTICE`](../NOTICE).
