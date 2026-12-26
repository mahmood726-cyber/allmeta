# B7 residual validation (gsdesign simulation panel, HTA vs heemod vignette models, TSA vs RTSA definitions)

Run 23 Dec 2026 on top of `validation/b7` (PR 1318, not repeated here). R 4.6.0 (ucrt), gsDesign 4.0.0, rpact 5.0.0, heemod 1.1.1, RTSA 0.2.2, metafor 5.2.1. Page values come from running the repo's own page code (gsdesign and tsa pages in Edge via Playwright; HTA engine through the repo's vm harness in node), full precision. Nothing was tuned: where the page and R differ the table says so.

Regenerate: `python gs_sim_page_run.py` (ITER=1000000) then `Rscript gs_sim_check.R`; `node hta_vignette_page_run.cjs` then `Rscript hta_vignette_check.R`; `Rscript rtsa_reference.R`, `python tsa_rtsa_page_run.py`, `Rscript rtsa_compare.R`; `node override_propagation_probe.cjs`.

## 1. HTA engine vs heemod, vignette models and every within-cycle convention

Models: the two models of heemod's own vignette `i_reproduction` (DMHEE / Briggs HIV model, 4 states, 20 cycles, method "end", costs 6% with `discount(first=TRUE)`; total hip replacement, 5 states, 60 cycles, method "beginning", age and sex life-table look-up, Weibull revision hazard, costs 6% and utilities 1.5%), transcribed into page JSON (`hta_vignette_page_run.cjs`; the mortality look-up table is the vignette's, written as nested `if`), plus the earlier markov_simple and Well-Sick-Dead models.

Conventions (what each setting computes, verified here):

| setting | cohort weights on time points a_t | discount factor on a_t | heemod equivalent | match |
|---|---|---|---|---|
| page `end` | t = 1..N, weight 1 | (1+r)^-t | `method="end"` with `discount(first=TRUE)` | exact: 1e-11 |
| page `start` | t = 0..N-1, weight 1 | (1+r)^-t | `method="beginning"` with `discount(first=FALSE)` | exact: 1e-11 |
| page `trapezoidal` | t = 0..N, weights 1/2,1,..,1,1/2 | (1+r)^-t, applied to each time point | none among the built-in methods. heemod accepts a user function as `method`; `counts_i = (a_{i-1} + d a_i)/2` with `d = 1/(1+r)` and `discount(first=FALSE)` reproduces it | exact: 3e-11 (equal rates; with unequal cost and QALY rates each outcome is read from its own run) |
| heemod `life-table` | average of a_{t-1}, a_t | (1+r)^-(i-1) applied to the cycle average | (not what the page does) | differs by design: page lower by 1.6% on markov_simple; see below |

| claim | R package | page | R | agree? |
|---|---|---|---|---|
| DMHEE, page `end` vs `end`+first=TRUE: costs mono, comb; life-years; ICER | heemod 1.1.1 vignette code | 44663.453564, 50601.651331; 7.991207, 8.937389; ICER 6275.955604 | same | yes, max abs diff 1.5e-11 |
| DMHEE, `start` vs `beginning` and `trapezoidal` vs user-function (lamivudine timing mapped to time points, below) | heemod | mono 49592.376053 / 47127.914808, comb 55756.040541 / 53178.845936 | same | yes, max 2.2e-11; ICER 6427.175605 both |
| DMHEE with NO discounting, all three settings | heemod | 63745.2126, 68442.2148, 66093.7137 (mono) | same | yes, 3e-11 |
| Hip replacement, page `start` vs `beginning` (the vignette's own method): costs, QALYs, ICER (np1 vs standard) | heemod 1.1.1 vignette code | standard 512.432667, 14.652830; np1 610.311246, 14.697341; ICER 2198.977325 | same | yes, 0 |
| Hip, `end` and `trapezoidal` (user function with separate cost and QALY discount factors) | heemod | trapezoidal ICER 120.808647 | same | yes, 0 |
| markov_simple and Well-Sick-Dead, trapezoidal via user function (3.5%) | heemod | 5395.176273; ICER 5056.061044 | same | yes, 6e-12 |
| page trapezoidal vs heemod built-in `life-table` | heemod | DMHEE mono costs 47127.91, ICER 6427.18; hip standard QALYs 14.6530 | 48467.82; 6616.40; 14.7629 | NO, convention difference (the earlier b7 finding), now fully explained and removable |

Total: 45 equivalent-convention comparisons, all agree, max abs diff 2.9e-11 (`hta_vignette_output.txt`, `hta_vignette_comparison.csv`).

Time-varying state values (not a defect, a definition): heemod's `cost_lami = ifelse(model_time <= 2, ...)` is a value of a cycle; the page evaluates state values at time points. The same two cycles of lamivudine therefore need `cycle <= 2` under `end`, `cycle <= 1` under `start`, and L, L, L/2 on time points 0, 1, 2 under `trapezoidal` (weights 1/2, 1, 1/2). With the unmapped expression the page and heemod differ by 1830.56 (start) and 915.28 (trapezoidal) on combination costs; this is listed in the output and not hidden.

**Finding (page behaviour, not changed):** a strategy `parameter_overrides` entry for parameter `a` does not reach another base parameter defined as an expression in `a` (`buildContext` evaluates base expressions before applying overrides). `override_propagation_probe.cjs`: state cost `b = 2 * a`, override a = 300, expected 600, page returns 200. The vignette models therefore override the derived expressions directly. Anyone building strategies through overrides of an upstream parameter gets the base value in every derived parameter.

## 2. gsdesign page simulation panel vs exact operating characteristics

The page's own Simulate button (`G.simulateMeans`, xoshiro128** seeded) at 1,000,000 trials per mean difference, 7 scenarios, bounds read from the page's own design export. Reference for SSR off: exact probabilities from `gsDesign::gsProbability` with information `cumN/(4 sd^2)` and the page's bounds (futility as stopping bounds). Monte Carlo standard error per quantity is sqrt(p(1-p)/n). For SSR on there is no closed form: reference is `rpact::getSimulationMeans` (200,000 trials, independent RNG), combined SE of both.

| scenario | what | comparisons | worst |z| (MC SE) |
|---|---|---|---|
| A, B, C | default OBF 4 looks, N 60, sd 5, diffs 0..4; inverse normal (two seeds) and pooled-data test statistic | 35 each | 2.82, 1.91, 1.93 |
| D | same with non-binding OBF futility | 40 | 2.87 |
| E | 3 looks, timing .3/.6/1, HSD gamma -2 futility, N 120, sd 3 | 28 | 2.67 |
| F, G | SSR on (conditional power 0.8, stage size 20-80; observed effect, then assumed effect 2) vs rpact simulation | 30 each | 1.72, 2.37 |

233 comparisons (rejection overall and per look, early stop, futility stop, expected N), no difference beyond 4 SE; mean z 0.013, SD of z 0.98, 10 of 233 beyond 2 SE (4.3%, 4.6% expected). The z values behave as pure Monte Carlo noise. Exact reference quantities: (rejection under the null 0.02500 vs page 0.02501). rpact's design bounds equal the page's within 7.6e-7.

## 3. TSA page vs RTSA 0.2.2 under RTSA's own definitions

RTSA's information fraction is cumulative patients / heterogeneity-adjusted required patients (HARIS 12554; fraction at look 14 = 4342/12554 = 0.345866, reproduced from the data to 5e-16), and RTSA spends alpha/2 on each side (per-side). The page's default is inverse-variance information / RIS (0.2802) and total two-sided spending. The page already exposes `spendingConvention: "per-side"` and a free `tGrid` in `__almTsaCompute`. Boundary at the 14th trial, 2 x 2:

| | page total-two-sided spending | per-side spending |
|---|---|---|
| page fractions (0.2802) | 3.702965 (as shipped) | 4.076219 |
| RTSA fractions (0.3459) | 3.332835 | **3.636352** (RTSA: 3.637097) |

With RTSA's fractions and per-side spending the page's boundaries are 5.9500, 5.4612, 3.6364, 1.9608 against RTSA 5.9460, 5.4557, 3.6371, 1.9608 (max 5.6e-3, at a spending increment of order 1e-9; the page's boundaries reproduce the per-side spending function to 5e-8 in probability, RTSA's reported ones to 4e-7). The adjusted confidence interval formula (estimate +/- boundary x standard error) with RTSA's boundary reproduces RTSA's interval 0.231462 to 0.949218 to 1e-15; with the page's own boundary it is 0.2285 to 0.9614. So the disagreement reported earlier is entirely the two definitions (information fraction and spending convention). RTSA's required sample size (4616, HARIS 12554) was only reconstructed approximately (closed form 4607 patients, 0.2% lower; adjusted 12553); the exact timing vector is taken from RTSA.
