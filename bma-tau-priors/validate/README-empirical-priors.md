# Informative prior for the heterogeneity, from earlier meta-analyses

The panel "Informative prior for the heterogeneity, from earlier meta-analyses" on the tau-priors page offers the two
published sets of empirical priors for the between-study variance τ²:

- Turner, Jackson, Wei, Thompson and Higgins (2015, Stat Med 34:984-998, doi 10.1002/sim.6381), Table IV: log-normal
  priors for log odds ratios, 16 outcome types by 5 comparison types, and one general setting;
- Rhodes, Turner and Higgins (2015, J Clin Epidemiol 68:52-60, doi 10.1016/j.jclinepi.2014.08.012), Table 3 and
  appendix: log-t priors (5 degrees of freedom) for standardised mean differences, 8 outcome types by 3 comparison
  types, for three groups of medical areas, and one general setting.

In R these are `bayesmeta::TurnerEtAlPrior` and `bayesmeta::RhodesEtAlPrior`, used as
`bayesmeta(y, sigma, tau.prior = prior$dprior)`. The panel shows the chosen prior (parameters, median and 95% range of
τ), and the posterior for the studies in the input box with a flat prior on μ: mean, standard deviation, median,
equal-tailed and shortest intervals for μ, for τ and for the effect in a new study, the interval for τ², the probability
that μ is below 0, the R call and a CSV. Nothing in the model-averaging results above it changes.
Parser warnings, including decimal-comma ambiguities and their input line numbers, are retained beside the results
and in the CSV. These rows are still interpreted by the shared parser; the warnings ask the user to check that reading.

Code: `bma-tau-priors/empirical-priors.js` (`AlmEmpiricalPriors`) and `empirical-priors-ui.js`. The tables in the code
were generated from the output of bayesmeta, not typed. μ is integrated out exactly; τ by composite 20-point
Gauss-Legendre on log τ. Below τ_c (τ_c² = 1e-20 of the smallest variance) the likelihood is constant in double
precision, so that part of each integral is the likelihood at 0 times the prior's CDF, exactly: the log-t prior has a
density that is unbounded at τ = 0, which ordinary quadrature from 0 handles badly.
Before returning summaries, each retained integration panel is checked against two half-panels for mass and
centered moments (relative discrepancy threshold `1e-8`, scaled by the sum of absolute contributions;
the conditional mean also uses its conditional uncertainty scale to avoid testing roundoff against zero).
Inputs that fail this resolution check are refused; the grid is not adaptively refined.
This check covers the retained panels only; it does not bound the omitted upper tail.

## Check against R

`empirical-priors-reference.R` runs bayesmeta 3.5 (from its CRAN source, R 4.5.1) and, for the posteriors, a
separate adaptive quadrature in base R (`integrate`, `uniroot`). Its interval search follows the same strategy as
the page, so agreement alone is not an independent check that an interval is shortest.
`empirical-priors-reference-build.mjs` makes `empirical-priors-reference.json`. `empirical-priors-published.json` holds
Table IV and Table 3 as transcribed from the full text in PubMed Central.

The JavaScript quadrature and the R reference both stop at `log(τ) = 340`.
The differences below measure agreement between truncated calculations, not bounds on accuracy for the untruncated posterior.
In particular, both omit the remaining upper-tail contribution to the posterior second moments.
For the constructed three-study input with effects `[0.1, 0.15, 1.6]`, variances `[0.01, 0.02, 0.015]`,
and the Rhodes obstetric / pharmacological versus pharmacological / respiratory prior, JavaScript gives
τ SD `0.7122165940727385`; independent base-R integration including the moment tail gives
`0.7122165942461289` (relative difference `2.43e-10`, larger than the `2e-13` agreement below).
The tail check integrates through `u = log(τ) = 40` and adds the log-t survival probability times
`1 / (2π√3)` to the unnormalised second moment: for three studies, `L(exp(u)) exp(2u)` tends to that constant,
with exponentially small corrections at this cutoff. This leaves the four-decimal SD unchanged (`0.7122`).
This numerical regression is not a research finding or a uniform error bound for other inputs.

| What | Cases | Result |
|---|---|---|
| Prior parameters and label, every setting of both functions | 322 | identical to bayesmeta |
| Prior density, log density, CDF and quantiles | 322 settings, 9 values of τ, 5 probabilities | 5.3e-15 |
| Built-in tables against the published tables | 80 + 24 cells and both general settings | identical |
| Posterior of μ, τ and a new study against R quadrature with the same upper cutoff | 104 fits (13 data sets, 8 priors) | observed agreement, excluding shared tail error: means, medians, limits 3e-13 of the interval width; SDs 2e-13; shortest intervals 3e-11 |
| Posterior against bayesmeta, Turner priors | 52 fits | τ: 6e-10. μ and new study: means 6e-5, limits up to 5e-3 of the interval width, SDs up to 1% (bayesmeta approximates these on a grid, see below) |
| Posterior against bayesmeta, Rhodes priors, default settings | 52 fits | bayesmeta stopped in all 52, in this R build and on desktop R 4.6.0 (see below); the page agrees with the truncated R quadrature as above |
| Posterior against bayesmeta, Rhodes priors, `rel.tol.integrate = 1e-6` | 52 fits | 41 complete on desktop R, 11 still stop. For the 38 that completed here: τ limits 1.5e-5 of its interval width; μ 1.1e-3 and new study 3.5e-3 of the width of the interval for μ; SDs see below |

Tests: `hub/shared/tests/unit/b6-bma-empirical-priors-r.test.mjs` (11),
`hub/shared/tests/bma-tau-priors-empirical.spec.mjs` (6),
`bma-tau-priors/tests/empirical-priors-regressions.test.mjs` (4), and
`bma-tau-priors/tests/test_empirical_priors_interval.py` (1, requires Rscript).
`bma-tau-priors/tests/empirical-priors-accuracy-claims.test.mjs` checks the tail counterexample and this qualification.

Export tolerance and validation scope:

| Setting | Tolerance | Evidence |
|---|---|---|
| Exported Rhodes R setting | `rel.tol.integrate = 1e-5` | Generated-code assertion; separate execution on the five-study example below |
| Stored Rhodes comparisons | `rel.tol.integrate = 1e-6` | 52 entries in `rhodes_tol`; completion and accuracy results above |

The 52 stored comparisons at `1e-6` do not validate the exported `1e-5` setting.
The separate export check uses the general Rhodes prior with effects `-0.5, -0.1, -0.8, 0.2, -0.35`
and variances `0.04, 0.06, 0.09, 0.05, 0.03`; the generated script completed on R 4.6.0 with bayesmeta 3.5.
Successful execution of that example is not a
52-case accuracy validation at `1e-5`.

`bma-tau-priors/tests/empirical-priors-resolution.test.mjs` checks this distinction and the refusal for a
constructed input of 10,000 alternating effects `-0.2, 0.2`, all variances `0.01`, with the general Turner prior.
Independent adaptive integration in base R gives τ SD `0.001633360067`; the unchecked fixed grid gave
`0.001724097788`, and its nominal 95% central interval contained only `0.939139466954` posterior probability.
These are numerical regression inputs, not research findings. The stored 104-fit comparisons are unchanged.

The stored 104-fit reference predates the interval boundary correction. Both implementations previously accepted
an interval starting at zero from local density behavior, without comparing an interior candidate. Both now compare
their widths. A constructed regression with effects `0, 0.56`, variances `0.01, 0.01`, and the general Rhodes prior
gives a 95% shortest τ interval of approximately `[0.0420455, 1.4009884]` (width `1.3589429`), narrower than
`[0, 1.3786171]`. The new R test integrates this two-study posterior separately to check the candidate's probability
and exercises the reference interval routine; the JavaScript test checks probability and width as well. The existing
104 stored comparisons still pass; the full reference has not been regenerated for this correction.

## Where the page differs from R, and why

1. **bayesmeta does not complete any fit with a Rhodes prior at its default settings.** All 52 calls
   `bayesmeta(y, sigma, tau.prior = RhodesEtAlPrior(...)$dprior)` stopped inside `integrate()`: "the integral is
   probably divergent" (21), "extremely bad integrand behaviour" (16), "roundoff error is detected in the
   extrapolation table" (15). This includes the example on the help page of `RhodesEtAlPrior` itself
   (dat.normand1999, resource use). The reference was run in R 4.5.1 compiled to WebAssembly with bayesmeta 3.5; the
   same 52 calls were then repeated on a desktop R 4.6.0 with bayesmeta 3.5 and stopped there as well, so this is
   not a property of the build. The cause is the pairing of the prior with bayesmeta's default tolerance: a
   t-distribution on log τ has a density in τ that grows without bound as τ goes to 0 (it is still integrable),
   bayesmeta integrates the posterior density over τ from 0, and it asks `integrate()` for a relative accuracy of
   `rel.tol.integrate = 2^16 * .Machine$double.eps` (1.5e-11), which the quadrature cannot certify next to that
   singularity.
   **With `rel.tol.integrate = 1e-6`** (part 4 of the reference script, stored as `rhodes_tol` in the JSON) 41 of the
   52 fits complete on desktop R and 11 still stop with "the integral is probably divergent". In the WebAssembly build
   11 stop with that message as well (7 of them with the resource use / cancer prior; no data set loses all four
   priors), 38 complete and 3 (dat.hackshaw1998, 37 studies) did not finish within the five minutes allowed per
   fit. The 38 agree with the page: limits and median of τ within 1.5e-5 of the interval
   width, mean and limits of μ within 1.1e-3 and limits for a new study within 3.5e-3 of the width of the interval for μ; the desktop run gave the same
   picture for its 41 (τ 1.5e-5, μ and new study within 0.3%). The page's R code therefore passes
   `rel.tol.integrate = 1e-5` for these priors and says why (the reference run above used 1e-6, which stops on some ordinary data, e.g. effects -0.5, -0.1, -0.8, 0.2, -0.35 with variances 0.04, 0.06, 0.09, 0.05, 0.03; 1e-5 completes there). The page itself integrates on log τ and treats the part
   next to 0 in closed form; it gives a posterior for all 52 with the observed agreement against the truncated R
   quadrature reported above. This comparison excludes their shared upper-tail error.
   **Posterior SDs with two or three studies.** With two studies and a log-t prior the posterior SDs of τ, μ and a
   new study are infinite: for large τ the likelihood falls as 1/τ and the prior density as 1/(τ (log τ)^6), so
   E(τ²) does not exist. The page shows "—" with a note. bayesmeta (at 1e-6, 6 fits) prints NA for the SD of τ but a
   finite SD for μ and for a new study (for example 1.33 and 2.31 for the "two studies, conflicting" set with the
   general prior), which is an artefact of where its grid ends. With three studies the SDs exist but the tail is
   still heavy, and bayesmeta's SDs of μ and of a new study are 2 to 4% too small; from five studies on they are
   within 1% (see item 2).
2. **bayesmeta's summaries for μ and for a new study are approximations.** bayesmeta represents the posterior of μ as
   a mixture over a grid of τ values (arguments `delta = 0.01`, `epsilon = 0.0001`). Against the truncated R quadrature its
   posterior SD of μ is up to 0.4% off and that of a new study up to 1%; interval limits move by up to 0.5% of the
   interval width. Its results for τ, computed directly, agree with the page to 6e-10 (shortest interval for τ: 0.7%,
   it is found by a numerical search). The page uses numerical quadrature, with agreement measured by the tests above.
3. **Placebo or control against placebo or control**: both R functions stop with "subscript out of bounds" (40
   settings); the page says that this comparison is not in the tables.
4. **The cell printed as −3.85** (next section).

## The cell printed as −3.85

Rhodes Table 3 prints t(−3.85, 1.93², 5) for a mental health outcome with a non-pharmacological intervention, and
bayesmeta returns it. The paper's own worked example (section 3.4 and Table 4, exercise for depression in chronic
kidney disease) uses the same t(−3.85, 1.93², 5), so the value appears twice in the paper. Three things point to −2.85
instead; the paper does not settle which was intended, and this page does not call the cell a misprint:

- the median of τ² printed in the same cell is 0.058 = exp(−2.85); exp(−3.85) is 0.021. In the other 23 cells the printed
  median is within 8% of exp(location);
- in the other seven rows the third column is exactly 0.14 above the first; here it is 0.86 below;
- bayesmeta's respiratory and cancer tables are a constant shift of Table 3 (−1.90 or −1.91, and +2.55 or +2.56) in
  every cell but this one (−0.91 and +3.56).

Table 3 also prints a negative scale in another cell (t(−2.83, −2.70², 5), resource use, pharmacological against
pharmacological), so the table has at least one typographical slip.

The page keeps the printed value by default, as R and as the paper's worked example, says so beside the prior, and offers −2.85 on request (the R code then
defines the density by hand). With −3.85 the prior median of τ is 0.146 instead of 0.240.

Two more cells break the same patterns and are used as bayesmeta has them, with a note, because the appendix tables are
not in PubMed Central and could not be checked: cancer, internal and external structure-related outcome,
pharmacological against placebo (location −0.13 where the shift gives +0.13), and respiratory, obstetric outcome,
non-pharmacological (scale 2.21 where Table 3 has 2.11).

## Refusals

Fewer than two studies; unreadable input lines; a variance that is not positive; placebo or control against placebo or
control (not a comparison in either table); insufficient quadrature resolution for the supplied data
(including the concentrated 10,000-study regression above). The panel reports the refusal and offers no result or CSV.

## Not covered

The inverse-gamma versions of the Rhodes priors (appendix); priors for other effect measures; posterior modes in the panel; a prior
on μ other than flat (the page "Bayesian meta-analysis" has informative priors on μ).

The exported `asBmaPrior` adapter preserves the Rhodes density's infinite limit at zero,
so BMA reports the boundary mode `τ² = 0`, including when an interior local maximum exists.
The shared BMA integrator still starts at `log(τ) = -30` and omits lower-tail mass.
For the constructed input of eight zero effects with variances `1e-26`, the general Rhodes adapter
gives μ SD `5.634446999596241e-14`, versus `3.598116340708658e-14` from independent base-R integration
(about 56.6% too high). The empirical panel accounts for the lower tail; the adapter does not.
Correcting this shared-integrator limitation is outside this boundary-mode fix.

## To re-run

    BAYESMETA_SRC=/path/to/bayesmeta/R ALMEP_PART=0 Rscript bma-tau-priors/validate/empirical-priors-reference.R > part0.txt   # then parts 1 to 3
    node bma-tau-priors/validate/empirical-priors-reference-build.mjs part0.txt part1.txt part2.txt part3.txt
    node --test hub/shared/tests/unit/b6-bma-empirical-priors-r.test.mjs
