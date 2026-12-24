# B10 — transitivity permutation test: validation results

Module: `shared/transitivity-test.js` (UMD, window.`AlmTransitivityTest`). Page: `transitivity/index.html` (new "Formal check" panel).
Tests: `node --test tests/b10_transitivity_test.test.cjs tests/b10_transitivity_page.smoke.cjs` and `python -m pytest transitivity/tests`.
Simulation: `node validation/b10-transitivity-test/simulate.cjs 1000` (about 2.5 min; seeded, so identical output on re-run); raw numbers in `results.json`, table in `sim-table.md`.

**R was not run** (no R in this environment). Correctness oracles are brute-force enumerations written independently in the test file (explicit recursion over all distinct label assignments), plus hand-enumerated cases. Nothing here is a parity claim against any R package. We did not browse CRAN: "to our knowledge, unverified, no packaged transitivity test exists in netmeta or gemtc" is a statement of non-verification, not a finding.

## What it does
Per effect modifier, groups = the direct comparisons (the page's `node` column). Statistic T = sum_g k_g (m_g - m)^2 with n-weighted group means (plain means unless every study has n). Null = group labels exchangeable across studies. p-value: exact full enumeration when the number of distinct assignments is <= 200000 (page: 50000), else seeded Monte-Carlo (1+#)/(B+1). Holm across modifiers. SMD per pair of comparisons = weighted mean difference / pooled within-comparison SD of study values, flagged at |SMD| > 0.25, with an approximate 95% interval. Also reports the smallest attainable p, so "cannot reach 0.05 with this few studies" is visible.

## 1. Exactness (fail-first tests)
Tests were written before the module (first run failed: module missing). Hand cases: [1,2] vs [3,4] gives p = 2/6; [1,2,3] vs [10,11] gives p = 1/10 (10 assignments); three singleton groups give p = 1 (constant statistic); Holm [.01,.04,.03] -> [.03,.06,.06]; SMD of [1,2,3] vs [4,5,6] = 3. 12 random small cases (some n-weighted) match the brute-force oracle to 1e-12. Seeded Monte Carlo is reproducible, differs by seed, and is within 0.01 of the exact value (34650-assignment case). Page smoke test (Chromium, 390 px): panel renders, no horizontal overflow, column-scoped headers, no console errors.

## 2. Simulation design
Triangle network A,B,C (3 comparisons, one inconsistency df: node-split and design-by-treatment (DBT) give identical p there, so they are one competitor) and complete 4-treatment network A-D (6 comparisons, 3 df). Studies split evenly over comparisons, k = 6, 12, 18, 30 (K4: 12, 18, 30). True effects theta = (0, .3, .5, .2), study se = 0.25, tau = 0.1, DL tau-squared in the repo engine (`nma-inconsistency/index.html` `nodeSplit`, `dbt`, loaded in vm unchanged). A study-level modifier x ~ N(0,1) (+ delta in the A-vs-C comparison only); treatment C's effect vs A is modified by b·x, so the A-vs-C direct effect is biased by b·delta. 1000 replications per cell (Monte-Carlo SE about 0.007 near 0.05, about 0.015 near 0.5). Transitivity test: 999 permutations when not enumerable (<= 40000 assignments), alpha 0.05.
Scenarios: S1 null (plus two extra balanced null modifiers, to check Holm family-wise error); S2 imbalance only (delta = 1 SD, b = 0); S3 imbalance + effect modification (delta 1, b .5); S4 (delta 1, b 1); S5 effect modification but balanced (delta 0, b 1); S6 inconsistency from an unmeasured modifier (bias .5 on A-vs-C, x balanced); S7 small imbalance (delta .5, b 1).

## 3. Full table (rates at alpha = 0.05)
Columns: "trans raw p" = permutation p < .05 for x; "trans Holm" = Holm-adjusted across the modifiers in the run; "pair SMD>0.25" = any pair flagged; "SMD CI beyond 0.25" = any pair whose 95% interval lies wholly beyond +-0.25; node-split any = min of unadjusted node-split p < .05; node-split Holm = Holm over splits; "NS or DBT" = either; "trans only / inc only / both" = joint outcomes of the transitivity flag and (node-split-any or DBT).

| net | scenario | k | trans raw p | trans Holm | pair SMD>0.25 | SMD CI beyond 0.25 | node-split any | node-split Holm | DBT | NS or DBT | trans only | inc only | both |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| tri | S1 null (no imbalance, no effect modification) | 6 | 0.000 | 0.000 | 1.000 | 0.266 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| tri | S1 null (no imbalance, no effect modification) | 12 | 0.054 | 0.020 | 1.000 | 0.154 | 0.034 | 0.004 | 0.034 | 0.034 | 0.020 | 0.034 | 0.000 |
| tri | S1 null (no imbalance, no effect modification) | 18 | 0.034 | 0.012 | 0.999 | 0.108 | 0.036 | 0.008 | 0.036 | 0.036 | 0.012 | 0.036 | 0.000 |
| tri | S1 null (no imbalance, no effect modification) | 30 | 0.036 | 0.015 | 0.995 | 0.087 | 0.045 | 0.013 | 0.045 | 0.045 | 0.014 | 0.044 | 0.001 |
| tri | S2 imbalance only (delta=1 SD, b=0) | 6 | 0.000 | 0.000 | 0.985 | 0.204 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 | 0.000 |
| tri | S2 imbalance only (delta=1 SD, b=0) | 12 | 0.228 | 0.228 | 0.986 | 0.247 | 0.039 | 0.010 | 0.039 | 0.039 | 0.223 | 0.034 | 0.005 |
| tri | S2 imbalance only (delta=1 SD, b=0) | 18 | 0.357 | 0.357 | 0.993 | 0.341 | 0.039 | 0.008 | 0.039 | 0.039 | 0.342 | 0.024 | 0.015 |
| tri | S2 imbalance only (delta=1 SD, b=0) | 30 | 0.578 | 0.578 | 0.995 | 0.493 | 0.043 | 0.007 | 0.043 | 0.043 | 0.555 | 0.020 | 0.023 |
| tri | S3 imbalance + effect modification (delta=1, b=0.5) | 6 | 0.000 | 0.000 | 0.982 | 0.164 | 0.010 | 0.000 | 0.010 | 0.010 | 0.000 | 0.010 | 0.000 |
| tri | S3 imbalance + effect modification (delta=1, b=0.5) | 12 | 0.211 | 0.211 | 0.980 | 0.226 | 0.185 | 0.063 | 0.185 | 0.185 | 0.092 | 0.066 | 0.119 |
| tri | S3 imbalance + effect modification (delta=1, b=0.5) | 18 | 0.341 | 0.341 | 0.973 | 0.323 | 0.257 | 0.107 | 0.257 | 0.257 | 0.146 | 0.062 | 0.195 |
| tri | S3 imbalance + effect modification (delta=1, b=0.5) | 30 | 0.555 | 0.555 | 0.990 | 0.472 | 0.437 | 0.237 | 0.437 | 0.437 | 0.195 | 0.077 | 0.360 |
| tri | S4 imbalance + effect modification (delta=1, b=1) | 6 | 0.000 | 0.000 | 0.978 | 0.178 | 0.016 | 0.000 | 0.016 | 0.016 | 0.000 | 0.016 | 0.000 |
| tri | S4 imbalance + effect modification (delta=1, b=1) | 12 | 0.236 | 0.236 | 0.984 | 0.253 | 0.246 | 0.068 | 0.246 | 0.246 | 0.074 | 0.084 | 0.162 |
| tri | S4 imbalance + effect modification (delta=1, b=1) | 18 | 0.355 | 0.355 | 0.985 | 0.335 | 0.324 | 0.158 | 0.324 | 0.324 | 0.112 | 0.081 | 0.243 |
| tri | S4 imbalance + effect modification (delta=1, b=1) | 30 | 0.604 | 0.604 | 0.989 | 0.510 | 0.535 | 0.360 | 0.535 | 0.535 | 0.133 | 0.064 | 0.471 |
| tri | S5 effect modification, balanced (delta=0, b=1) | 6 | 0.000 | 0.000 | 0.969 | 0.091 | 0.002 | 0.000 | 0.002 | 0.002 | 0.000 | 0.002 | 0.000 |
| tri | S5 effect modification, balanced (delta=0, b=1) | 12 | 0.057 | 0.057 | 0.924 | 0.058 | 0.059 | 0.010 | 0.059 | 0.059 | 0.030 | 0.032 | 0.027 |
| tri | S5 effect modification, balanced (delta=0, b=1) | 18 | 0.049 | 0.049 | 0.891 | 0.042 | 0.058 | 0.019 | 0.058 | 0.058 | 0.029 | 0.038 | 0.020 |
| tri | S5 effect modification, balanced (delta=0, b=1) | 30 | 0.029 | 0.029 | 0.837 | 0.017 | 0.042 | 0.012 | 0.042 | 0.042 | 0.014 | 0.027 | 0.015 |
| tri | S6 inconsistency from an UNMEASURED modifier (hidden bias 0.5, x balanced) | 6 | 0.000 | 0.000 | 0.969 | 0.098 | 0.010 | 0.000 | 0.010 | 0.010 | 0.000 | 0.010 | 0.000 |
| tri | S6 inconsistency from an UNMEASURED modifier (hidden bias 0.5, x balanced) | 12 | 0.052 | 0.052 | 0.923 | 0.061 | 0.434 | 0.157 | 0.434 | 0.434 | 0.031 | 0.413 | 0.021 |
| tri | S6 inconsistency from an UNMEASURED modifier (hidden bias 0.5, x balanced) | 18 | 0.048 | 0.048 | 0.917 | 0.046 | 0.648 | 0.409 | 0.648 | 0.648 | 0.013 | 0.613 | 0.035 |
| tri | S6 inconsistency from an UNMEASURED modifier (hidden bias 0.5, x balanced) | 30 | 0.045 | 0.045 | 0.846 | 0.028 | 0.901 | 0.773 | 0.901 | 0.901 | 0.003 | 0.859 | 0.042 |
| tri | S7 small imbalance (delta=0.5, b=1) | 6 | 0.000 | 0.000 | 0.972 | 0.106 | 0.005 | 0.000 | 0.005 | 0.005 | 0.000 | 0.005 | 0.000 |
| tri | S7 small imbalance (delta=0.5, b=1) | 12 | 0.081 | 0.081 | 0.937 | 0.083 | 0.098 | 0.021 | 0.098 | 0.098 | 0.037 | 0.054 | 0.044 |
| tri | S7 small imbalance (delta=0.5, b=1) | 18 | 0.116 | 0.116 | 0.930 | 0.110 | 0.115 | 0.038 | 0.115 | 0.115 | 0.051 | 0.050 | 0.065 |
| tri | S7 small imbalance (delta=0.5, b=1) | 30 | 0.192 | 0.192 | 0.911 | 0.131 | 0.194 | 0.085 | 0.194 | 0.194 | 0.075 | 0.077 | 0.117 |
| k4 | S1 null (no imbalance, no effect modification) | 12 | 0.063 | 0.019 | 1.000 | 0.309 | 0.143 | 0.002 | 0.001 | 0.143 | 0.018 | 0.142 | 0.001 |
| k4 | S1 null (no imbalance, no effect modification) | 18 | 0.042 | 0.009 | 1.000 | 0.300 | 0.154 | 0.012 | 0.021 | 0.154 | 0.007 | 0.152 | 0.002 |
| k4 | S1 null (no imbalance, no effect modification) | 30 | 0.047 | 0.009 | 1.000 | 0.276 | 0.158 | 0.017 | 0.029 | 0.158 | 0.009 | 0.158 | 0.000 |
| k4 | S2 imbalance only (delta=1 SD, b=0) | 12 | 0.095 | 0.095 | 1.000 | 0.195 | 0.174 | 0.003 | 0.003 | 0.174 | 0.077 | 0.156 | 0.018 |
| k4 | S2 imbalance only (delta=1 SD, b=0) | 18 | 0.137 | 0.137 | 1.000 | 0.268 | 0.158 | 0.013 | 0.016 | 0.158 | 0.110 | 0.131 | 0.027 |
| k4 | S2 imbalance only (delta=1 SD, b=0) | 30 | 0.237 | 0.237 | 1.000 | 0.414 | 0.182 | 0.026 | 0.035 | 0.182 | 0.194 | 0.139 | 0.043 |
| k4 | S4 imbalance + effect modification (delta=1, b=1) | 12 | 0.096 | 0.096 | 0.999 | 0.188 | 0.403 | 0.053 | 0.044 | 0.403 | 0.013 | 0.320 | 0.083 |
| k4 | S4 imbalance + effect modification (delta=1, b=1) | 18 | 0.147 | 0.147 | 1.000 | 0.301 | 0.508 | 0.168 | 0.168 | 0.508 | 0.015 | 0.376 | 0.132 |
| k4 | S4 imbalance + effect modification (delta=1, b=1) | 30 | 0.270 | 0.270 | 1.000 | 0.445 | 0.636 | 0.352 | 0.346 | 0.636 | 0.013 | 0.379 | 0.257 |
| k4 | S6 inconsistency from an UNMEASURED modifier (hidden bias 0.5, x balanced) | 12 | 0.039 | 0.039 | 1.000 | 0.097 | 0.429 | 0.030 | 0.028 | 0.429 | 0.023 | 0.413 | 0.016 |
| k4 | S6 inconsistency from an UNMEASURED modifier (hidden bias 0.5, x balanced) | 18 | 0.067 | 0.067 | 1.000 | 0.156 | 0.611 | 0.183 | 0.215 | 0.611 | 0.028 | 0.572 | 0.039 |
| k4 | S6 inconsistency from an UNMEASURED modifier (hidden bias 0.5, x balanced) | 30 | 0.046 | 0.046 | 0.998 | 0.115 | 0.851 | 0.533 | 0.575 | 0.851 | 0.007 | 0.812 | 0.039 |

## 4. Findings (honest)
**Type I error.** Transitivity test raw-p rejection under the null is 0.054 (k=12), 0.034 (18), 0.036 (30) in the triangle and 0.037-0.053 over three modifiers after Holm (family-wise, both networks; K4 raw p 0.063 / 0.042 / 0.047). It is slightly conservative from discreteness, not anti-conservative. At k = 6 (2 studies per comparison) it never rejects: the smallest attainable exact p is 6/90 = 0.067, so the test cannot reach significance. The module reports this (`minP`, page shows "min p").
**Power to detect a planted 1-SD imbalance (S2, no effect on bias).** Triangle: 0.23 / 0.36 / 0.58 at k = 12 / 18 / 30. K4 (6 comparisons): 0.10 / 0.14 / 0.24. Low unless k is large; a non-significant result is weak reassurance, which the page says.
**Pairwise SMD flag > 0.25 is not usable as a decision rule.** With study-level means and few studies per comparison it fires in 99.5-100% of null runs (triangle k >= 12; K4 100%) because it ignores sampling error. The "interval wholly beyond 0.25" version fires in 9-15% of null triangle runs (k >= 12) and 28-31% of K4 null runs (6 pairs x several noisy intervals, no multiplicity control) and is not calibrated either. We kept the requested 0.25 flag as a descriptive display, show the interval beside it, and do not use it in the formal verdict.
**Versus node-split / design-by-treatment (no advantage).** Where the imbalanced modifier also modifies the effect (triangle, k = 12 / 18 / 30): S3 (b .5): transitivity .21/.34/.56 vs NS-or-DBT .19/.26/.44; S4 (b 1): .24/.36/.60 vs .25/.32/.54. These differences are within about 1-4 Monte-Carlo SE and the test is aimed at a different question (an observed imbalance, not an observed bias); we do not claim superiority. In K4, S4: transitivity .10/.15/.27 vs DBT .04/.17/.35 (node-split Holm .05/.17/.35): the inconsistency tests are more powerful at k = 18-30 (the 6-group omnibus permutation test dilutes the single shifted comparison).
**They flag different things.** Imbalance with no effect modification (S2): transitivity fires (0.58 at k = 30, triangle) while node-split/DBT stay near alpha (0.04): a real covariate imbalance that did not bias anything. Inconsistency from an unmeasured modifier (S6): transitivity stays at alpha (0.045 at k = 30) while DBT detects 0.90 (triangle) and 0.85 (K4 node-split-any; K4 DBT 0.58). When both occur (S4, triangle, k = 30) both fire in 47%, transitivity alone 13%, inconsistency alone 6%, so the two checks are complementary but not interchangeable; using the union raises detection of S4 at k = 30 from 0.54 to 0.67. Balanced effect modification (S5): no flags beyond alpha from either, as expected (no bias arises).
**K4 node-split "any" is anti-conservative** (0.14-0.16 in the null: six unadjusted tests), which is a known property of looking at many splits, not a defect of the repo code; Holm-adjusted it is 0.00-0.02.
**Limits.** One simulation family (normal x without measurement error, one shifted comparison, single-arm-per-study contrasts, no multi-arm studies, tau fixed at 0.1, DL tau-squared). The test uses study-level aggregates (ecological); it cannot see unmeasured modifiers, and with n-weighting the permutation null treats weights as exchangeable. Comparison/design labels must be supplied by the user in the `node` column; the old CV screen is unchanged.

## 5. Paper wording (suggested)
"We added a permutation test of whether each study-level effect modifier differs across the network's direct comparisons (exact enumeration when feasible, otherwise seeded Monte Carlo; Holm adjustment across modifiers), with pairwise standardised differences. In simulation (triangle and four-treatment networks, 1000 replications per cell) the test held its nominal level (rejection 0.03-0.06 for k >= 12) but had modest power (0.23-0.58 for a 1-SD imbalance in a triangle with k = 12-30, and 0.10-0.24 with six comparisons), and was not more powerful than node-splitting or the design-by-treatment test for detecting bias from effect modification. It addresses a different question (observed covariate imbalance rather than observed inconsistency), and the two flagged different networks. The 0.25 standardised-difference flag is descriptive and over-flags with few studies. To our knowledge, unverified, netmeta and gemtc do not package a test of this kind. R was not used in validation; correctness was checked against brute-force enumeration."

## pc2 R comparison (2026-12-23): permutation p-values against R coin and independent enumeration
Environment: R 4.6.0, coin 1.4.6, netmeta 3.6.1. This supersedes the "R was not run" statement above for the permutation p-values (not for the simulation study, which is unchanged). Scripts: `r-compare-dump.cjs` (seeded cases, page p-values: exact where enumerable, plus a forced Monte-Carlo run with B = 1e6) and `r-compare.R` (R side). Reproduce: `node r-compare-dump.cjs cases.json` (about 3 min) then `Rscript r-compare.R cases.json`.

Cases: 10 unweighted one-way layouts (2 to 5 groups, N = 4 to 40, shifts planted in some), 3 n-weighted layouts (all studies with n), 1 layout with heavy ties; 14 in all. R references: (a) `coin::independence_test(x ~ group, distribution = approximate(nresample = 2e5), teststat = "quadratic")` (unweighted cases only; coin has no weighted-mean statistic), (b) an independent R enumeration of all distinct label assignments (only where at most 1.5e6 assignments), (c) an independent R Monte-Carlo of the page's own statistic (2e5 shuffles, (1+ge)/(B+1)), which also covers the weighted cases.

| case | N | assignments | page p | page method | R exact | coin approx (2e5) | R MC (2e5) |
|---|---|---|---|---|---|---|---|
| u1 | 4 | 6 | 0.333333 | exact | 0.333333 | 0.333615 | 0.334223 |
| u2 | 7 | 35 | 0.028571 | exact | 0.028571 | 0.027995 | 0.027775 |
| u3 | 8 | 560 | 0.228571 | exact | 0.228571 | 0.229560 | 0.228084 |
| u4 | 12 | 34,650 | 0.547186 | exact | 0.547186 | 0.546845 | 0.547322 |
| u5 | 12 | 27,720 | 0.041126 | exact | 0.041126 | 0.040360 | 0.040965 |
| u6 | 20 | 1.2e10 | 0.035747 | MC 1e6 | n/a | 0.035325 | 0.035840 |
| u7 | 18 | 1.7e7 | 0.553520 | exact | n/a | 0.554125 | 0.552922 |
| u8 | 24 | 8.4e9 | 0.934433 | MC 1e6 | n/a | 0.934540 | 0.933460 |
| u9 | 40 | 4.7e21 | 0.130898 | MC 1e6 | n/a | 0.131000 | 0.131949 |
| u10 | 40 | 1.3e24 | 0.372809 | MC 1e6 | n/a | 0.373265 | 0.372788 |
| w1 (weighted) | 10 | 4,200 | 0.075714 | exact | 0.075714 | n/a | 0.075805 |
| w2 (weighted) | 8 | 70 | 0.171429 | exact | 0.171429 | n/a | 0.170264 |
| w3 (weighted) | 18 | 1.5e7 | 0.226796 | exact | n/a | n/a | 0.227989 |
| ties | 16 | 2.0e6 | 0.132672 | exact | n/a | 0.133245 | 0.132569 |

- Exact against exact: 7 cases, **identical** (maximum absolute difference 0, to the printed 6 decimals and in the stored doubles), including both small weighted cases.
- Against coin's Monte-Carlo p (11 unweighted cases): maximum absolute difference 0.00099, at most 1.6 Monte-Carlo standard errors. Page Monte-Carlo (B = 1e6) against the independent R Monte-Carlo or exact value, 4 cases: maximum |z| = 1.6. Weighted cases w1/w2 match the independent R enumeration exactly; w3 (exact, 1.5e7 assignments) is within Monte-Carlo error of the R shuffle value (0.226796 vs 0.227989; MC SE about 0.0009, z about 1.3).
- The page's default Monte-Carlo (nPerm = 9999) gave 0.0374 / 0.5486 / 0.9342 / 0.1293 / 0.3752 / 0.2295 / 0.1283 for u6, u7, u8, u9, u10, w3, ties against the reference values above; the largest gap is 0.0049 (u7), within the roughly 0.005 Monte-Carlo SE of B = 9999.
- Verdict: **claim HOLDS** (page p within Monte-Carlo error of coin and identical to enumeration). The statistic is a between-group sum of squares, which is a monotone function of the one-way quadratic form coin uses, so equal permutation p-values are expected, not a coincidence.

Packaged transitivity tests (what was and was not checked): `netmeta` 3.6.1 is installed; its exported functions (checked with `getNamespaceExports`) include `netsplit`, `decomp.design`, `netheat`, `netmetareg` (network meta-regression), `netimpact`, `netmeasures`, `netconnection`, but **no function that tests covariate balance or transitivity across comparisons**. `gemtc`, `crossnma`, `multinma`, `BUGSnet`, `rnmamod`, `lmPerm` are **not installed** here and were not installed, so the claim "to our knowledge, no packaged transitivity test exists in gemtc" remains unverified; for netmeta it is supported by the export list (not by the documentation).
- Limits: 14 cases, not the simulation study; R enumeration was capped at 1.5e6 assignments (larger exact page values are checked only against Monte-Carlo references); the page's `assessTransitivityTest` wrapper (Holm across modifiers, SMD table) was not compared against R, only `permutationTest`. Node tests: `tests/b10_transitivity_test.test.cjs` and `tests/b10_transitivity_page.smoke.cjs` 12 pass, 0 fail, 1 skipped; `python -m pytest transitivity/tests` 14 passed.
