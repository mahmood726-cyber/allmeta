# B7 comparisons: rerunnable page-vs-R-package checks

Each directory below holds a pre-declared grid and tolerances (`prereg.json`, committed before the first run), a Node runner that drives the
page's own engine, an R script that compares to the package and writes JSON, the committed result, `expected-counts.json`, and a
`node --test` file that **re-runs everything** and asserts the exact "N of M" plus a planted-defect control (one page number is
shifted beyond tolerance; the count must fall by exactly one).

Run: `B7_RLIB=<R library path> B7_REQUIRE_R=1 node --test <dir>/tests/b7-comparison.test.cjs` (needs `Rscript` and the packages named in the test).

| Page | Directory | Reference (as installed on pc2, R 4.6.0) | Result (matched of checks) |
|---|---|---|---|
| gsdesign | `gsdesign/validation/b7` | gsDesign 4.0.0 / rpact 5.0.0 | 2,176 of 2,176 / 2,048 of 2,048 (384 designs: bounds and inflation factor) |
| HTA | `HTA/validation/b7` | dampack 1.0.2.1000 / BCEA 2.4.83 / heemod 1.1.1 | 2,374 of 2,374 / 3,400 of 3,400 / **324 of 480** (see below) |
| tsa, sequential-ma | `tsa/validation/b7` | RTSA 0.2.2, ldbounds 2.0.2, gsDesign 4.0.0, metafor 5.0.1 | boundaries (page default convention): 196/286, 182/286, 170/286; per-side convention (post hoc arm): 260/286, 239/286, 221/286; metafor pooling and RIS: 3,039 of 3,039 |
| benefit-risk | `benefit-risk/validation/b7` | smaa 0.3.4 (+ base-R formulas) | 511 of 511 (smaa rank acceptabilities); 314 of 314 (base-R values, ranks, EVPI) |

Reading the less-than-complete results:

* **heemod 324 of 480.** Every disagreement is in a discounted run (rate 0.035) with half-cycle method `end` or `trapezoidal`; all 168 "start" checks
  and all undiscounted checks agree. For `end` the page value equals heemod's divided by exactly 1+r (ratio 1/1.035 to 1e-12 in all 84 checks): the
  page discounts end-of-cycle values from cycle 1, heemod's `discount()` leaves the first cycle undiscounted. For `trapezoidal` the ratio is not a
  constant factor (1.016-1.020). These are reported as results; neither convention was changed to obtain agreement.
* **Boundaries, sequential-ma/tsa.** With the page's default "total" two-sided spending convention every two-sided O'Brien-Fleming look differs from all three
  references (convention: z_{alpha/2}/sqrt(t)-type total spending vs per-side spending of alpha/2). The per-side arm was added after seeing that and is labelled
  post hoc. Remaining disagreements are mostly 1e-6 to 1e-4 and larger when two looks are nearly coincident; ldbounds and RTSA are themselves
  only accurate to a few 1e-5. The tolerance against gsDesign (1e-6) was declared before the run.
* benefit-risk: R replays the page's own random draws, so this validates value functions, weights, ranking, ties and EVPI aggregation given the same draws;
  it does not validate the sampler. smaa has no EVPI.
* gsdesign grid amended once before any result was seen (futility specs 2 to 1, runtime); see `_amendment` in its `prereg.json`.
* Not compared: LINEAR spending family, futility boundaries of sequential-ma, powerma, HTA multi-strategy CEAC/EVPI (the page works on the two-strategy incremental scatter).
