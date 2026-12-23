# B9 overlap-aware pooling: results (23 Dec 2026)

New: `shared/overlap-pooling.js`, an "Overlap-aware pooling" panel in `umbrella-overlap/`, `tests/b9_overlap_pooling.test.cjs`,
`umbrella-overlap/tests/pooling-panel.test.cjs`, and the seeded simulation `simulate.cjs` (output: `results.json`, 5000
replications per row, seed 20261221, Monte Carlo SE of a coverage near 95% is 0.3 points).

**Not run: R `ccaR` / `metaumbrella` comparison.** There is no R in this environment. Nothing here has been compared with any R
package. The only oracle is the independent implementation described in section 2.

## What it computes

Fixed-effect, normal (z) intervals. "Naive" pools the reviews' estimates as independent. Adjusted versions:

* **unique**: pool each unique primary study once (needs an effect and SE for every study).
* **glsExact**: GLS pool of the review estimates with cov(i,j) = sum over shared studies of w_k / (W_i W_j), exact when each
  review is the inverse-variance pool of its studies (needs study effects).
* **glsApprox** (only review-level estimate + SE): cov(i,j) = |S_ij| / sqrt(n_i n_j) * se_i * se_j, which assumes each shared
  study carries equal weight inside its review. The correlation matrix is the cosine similarity of the study sets, so it is
  positive semi-definite. A relative ridge of 1e-9 keeps the solve defined when reviews share all studies.

False-precision factor = naive CI width / adjusted CI width. Below 1 means the naive interval is too narrow.

## 1. Hand-computable cases (tests, all pass)

* Two reviews, studies a,b,c with SE 1, 0.5, 0.5 and effects 0.2, 0.5, 0.8, sharing b: review means 0.44 and 0.65, cov 0.1,
  GLS mean 0.608 and variance 0.12 (by hand), naive variance 1/13, unique-pool variance 1/9.
* 3 and 4 identical reviews: adjusted CI equals the single-review CI for unique, glsExact and glsApprox (to 1e-5); width ratio
  1/sqrt(k).
* Disjoint reviews: all adjusted methods equal naive, ratio 1.

## 2. Independent second implementation (oracle)

The test file contains a separate GLS: exact rational arithmetic (BigInt fractions, Gauss-Jordan inverse), versus the module's
floating-point elimination with ridge. Six designs with 2 to 4 reviews: pooled mean and variance agree to 1e-6, and the
per-review means to 1e-12. A closed-form two-review formula checks the approximation. The oracle checks the linear algebra,
**not** whether the covariance model is right for real data.

## 3. Coverage simulation (true effect 0.3, 4 reviews of 8 studies unless stated, 5000 replications)

Review estimate = inverse-variance pool of its studies; study variance v ~ U(0.02, 0.2); no heterogeneity (tau2 = 0).

| Design | mean CCA % | naive | unique | glsExact | glsApprox | width ratio glsApprox |
|---|---|---|---|---|---|---|
| disjoint | 0 | 94.7 | 94.7 | 94.7 | 94.7 | 1.00 |
| 25% core shared | 7.7 | 87.2 | 94.9 | 95.4 | 95.1 | 0.76 |
| 50% core shared | 20.0 | 79.0 | 95.2 | 95.4 | 95.6 | 0.64 |
| 75% core shared | 42.9 | 72.5 | 94.8 | 94.9 | 95.1 | 0.57 |
| identical | 100 | 66.7 | 95.6 | 95.6 | 95.6 | 0.50 |
| random pool 32 | 15.6 | 86.5 | 95.0 | 95.2 | 95.0 | 0.77 |
| random pool 16 | 38.0 | 78.1 | 95.2 | 94.9 | 94.5 | 0.65 |
| random pool 10 | 73.5 | 72.9 | 95.1 | 94.9 | 94.1 | 0.58 |
| unequal sizes 4,6,10,16, pool 20 | 30.4 | 81.1 | 95.1 | 95.2 | 94.9 | 0.70 |
| 10 reviews x 6 studies, pool 15 | 33.6 | 64.7 | 94.9 | 95.0 | **93.2** | 0.61 (exact: 0.49) |

Coverage is in % of 5000 intervals containing the truth.

## 4. Honest negatives and limits

* Naive pooling of overlapping reviews covers 65 to 87% instead of 95% in every overlapping design. This is the false-precision
  problem, confirmed.
* **The review-level approximation is not conservative: it under-covers** when many reviews overlap heavily (93.2% for 10
  reviews, 94.1% pool 10; with study variances spread log-uniformly over 0.005 to 1, random pool 16 gives 93.5% and unequal
  sizes 94.1%). The equal-weight assumption is wrong when study weights differ, and the interval is then too narrow. With
  study-level inputs, `unique` and `glsExact` stay at nominal (94.7 to 95.6).
* glsExact coverage being nominal is partly by construction (the simulated review estimates are exactly the inverse-variance
  pools the formula assumes). It validates the algebra, not real reviews, whose pooling models, outcomes and study subsets differ.
* **Heterogeneity breaks everything.** With tau2 = 0.03 (fixed-effect, no random effects) disjoint reviews already cover only
  88% and naive 55 to 77%; adjusted methods stay at 84 to 89%. The overlap adjustment fixes the dependence, not the
  missing between-study variance. A random-effects extension was not built.
* Reviews of different outcomes, effect measures, or with study subsets chosen by eligibility are not modelled. Real reviews
  rarely report an exact inverse-variance pool of their studies; supplying their reported estimate to glsApprox uses an
  approximate covariance of unknown accuracy.
* With identical or near-identical reviews whose estimates differ, GLS can give negative weights; the ridge only keeps the solve
  stable.
* Whether `unique` is "better" depends on having every study's effect and SE. Extraction errors there are not detected.

## 5. Suggested paper wording

"In the umbrella-overlap tool, overlap-aware pooling compares a naive pool of review estimates with an adjusted pool (each
unique primary study once, or generalised least squares with a covariance derived from shared studies). In a seeded simulation
(5000 replications per design; fixed-effect, no heterogeneity) naive pooling of four overlapping reviews gave 95% interval
coverage of 65 to 87% as overlap rose from CCA 8% to 100%, while study-level adjustment kept 94.7 to 95.6%. The
review-level approximation, which needs only each review's estimate and SE, was anti-conservative in dense overlap (93.2%
with ten reviews). Heterogeneity was not modelled, and results have not been compared with R packages (ccaR, metaumbrella)."
