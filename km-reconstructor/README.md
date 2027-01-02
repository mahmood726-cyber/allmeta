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
- Inputs are read as R users read them (decimal point, or `;` / tab with a decimal comma); a line that is not two
  numbers, an at-risk count that is negative, not whole or rising, a cohort of 0, or a reported total of events outside
  0..cohort is refused with a message rather than reconstructed.

- **How accurate it is** (simulation, `benchmark/beyond-r/km-reconstruction/`): the page shows the typical error of the hazard ratio, median and event count for your input regime. With only a starting N and a reported total, the optional *Match the reported total events* makes the event count equal the total (benchmark: error 30 -> 0.3 events); it differs from plain IPDfromKM and the R script then uses the matching `tot.events`.
- **Cautions next to the result**: inputs on which IPDfromKM 0.1.10 itself misleads are reproduced as IPDfromKM gives
  them and stated under the plot: an at-risk table that does not start at time 0, a reported total of events the
  reconstruction does not reach, a large final fall discarded by the clean-up of digitised points, and unevenly spaced
  at-risk times with the curve running past the last one (`tests/rbug_surv_cautions.test.cjs`).

- **Reading-tolerance bound for RMST** (optional, `km-envelope.js`): give how closely you read the curve (time and survival) and the RMST panel shows the range the difference in area under the *plotted* curves can take for that reading error, from the highest and lowest non-increasing curves that fit. Not a confidence interval and not the RMST of the reconstructed patients; it does not use the at-risk table, and it refuses a horizon past the last digitised point or points that cannot lie on one falling curve. Idea and reference numbers from the km-rmst-uncertainty protocol (v0.1, one data set so far): the engine equals that packet's bounds on all 12 arm bounds of the veteran example (checked outside the repository, which keeps no patient rows). `tests/km_envelope.test.cjs`.
- **A flat end dropped by the clean-up** is stated next to the result (caution M2): reconstructed times then stop before your last curve point.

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
