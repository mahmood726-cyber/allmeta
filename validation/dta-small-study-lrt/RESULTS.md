# HSROC small-study likelihood-ratio tests

Local implementation of Nonomiya and Nishida, *Small-study effects on the hierarchical summary ROC curve: latent accuracy and threshold trends in meta-analysis of diagnostic test accuracy*, supplied arXiv:2609.38297v2 text, dated 17 October 2026. This is an offline, paper-only implementation; the authors' Python repository was not accessed. No page is wired to this library.

## Method and implementation

`shared/dta-small-study-lrt.js` fits binomial counts for sensitivity and **false-positive rate**, with correlated normal random effects on their logits. Both means regress on centered `s = 1/sqrt(ESS)`, where `ESS = 4*n1*n0/(n1+n0)`. Shape `lambda = sdSensitivity/sdFPR = exp(-H)` is common across sizes. Accuracy is `bSensitivity/sqrt(lambda) - sqrt(lambda)*bFPR`; threshold is half the corresponding sum. This distinguishes changing the summary curve from moving its operating position.

The accuracy-null fit constrains `bSensitivity = lambda*bFPR`, leaving threshold free and re-estimating shape. A separate constrained fit tests the threshold null. The statistic is `D = 2*(logLikFull-logLikNull)` and the paper's finite-sample reference is `2*P(t[k-2] >= sqrt(D))`. This is not the Wald ratio of the printed accuracy estimate and its SE. The binomial-fit log-DOR comparator is a Wald contrast with the same t reference. Deeks uses ESS-weighted regression of empirical log-DOR, adding 0.5 to **every** cell of **every** study, with original denominators for ESS.

Adaptive Gauss-Hermite integration uses a damped Newton posterior mode and inverse-Hessian Cholesky rescaling, with 9 or 15 nodes per dimension. The implementation computes its quadrature nodes, fits deterministic multiple starts, and includes the full numerical covariance in delta-method SEs, including slope-shape covariances. Shape intervals exponentiate the t interval for minus H. Internal standardization of the size axis improves conditioning; returned slopes and covariance use the paper's original size units.

The optimizer here is bounded BFGS with Richardson numerical gradients, not the authors' L-BFGS-B plus Nelder-Mead polish. Paper bounds are retained: log SD in [-4,3], Fisher z in [-4,4]. An optimizer trial whose quadrature mode fails is rejected and the step shortened; rejected mode trials are counted in diagnostics. A failed accepted/final fit still raises an error. This implementation refuses boundary optima and convergence/information failures, whereas the paper retained flagged simulation fits. Its returned results therefore do not have the paper's simulation coverage.

Public functions: `fit`, `prepare`, `logLikelihood`, `likelihoodRatio`, `trends`, `fromLatent`, `shapeInterval`, `summarize`, `deeks`, `logit`, `fisherZ`, `tTwoSided`. Parameters are `[muSensitivity, slopeSensitivity, muFPR, slopeFPR, logSdSensitivity, logSdFPR, FisherZCorrelation]`. Counts must be nonnegative integers, each cell at most 10,000,000, and both disease groups nonempty. At least three studies and variable size are needed for these t(k-2) tests. Bad inputs and unidentified fits raise descriptive errors. Logit and Fisher-z helpers clamp exact boundaries at 1e-12. No HKSJ pooling or prediction intervals are produced; the HKSJ floor and prediction-interval df rules are inapplicable to this method.

## Paper numbers: scope of the checks

These are **printed-summary arithmetic and rounding-consistency checks**, not review refits. No Cochrane study-level data are loaded or copied into fixtures. All Table 2 values used below are the paper's reported fitted summaries, with IPG explicitly the **minimum-count** endpoint.

| Printed quantity | FIT | IPG minimum | Check |
|---|---|---|---|
| Entries / reference df | 23 / 21 | 42 / 40 | Inputs to the paper's t convention |
| Deeks slope, SE, p | -3.5, 4.1, .406 | -10.7, 4.1, .012 | p is checked against the interval allowed by rounding slope/SE to one decimal; this is not an exact estimate/SE reproduction |
| Fitted log-DOR slope, SE, p | -1.0, 2.7, .710 | -9.7, 3.6, .010 | Same rounding check; printed component sums are -0.99 and -9.67, which round to the printed slopes |
| Threshold and accuracy contributions | +2.95, -3.94 | -0.02, -9.65 | Checked against decomposition and input rounding intervals |
| Accuracy and threshold trends | -3.7, +3.9 | -9.7, +6.3 | Rounded inputs to that decomposition, not independently fitted outputs |
| Shape and 95% interval | 2.11 [1.73, 2.56] | 1.00 [.65, 1.53] | Rounding-consistency with Table S9 H (SE): -.75 (.09), +.00 (.21) |

Rounded input intervals mean half a unit of the last printed decimal: +/-0.05 for slopes/SEs, +/-0.005 for shapes/H/shape SEs, and +/-0.0005 for printed p values. Passing means overlap with the possible range, not recovery of the authors' unrounded values. In particular exactly 1.00 shape would give a zero threshold contribution, not the printed IPG -0.02; the unrounded shape is needed to reproduce it.

Table 1 definitions are checked with synthetic trend vectors over shapes 1/4, 1/2, 1, 2, 4: an accuracy null allows a threshold trend; a log-DOR null is different unless shape is one. Table S1/Section C.2 also prints synthetic generating log-DOR trends .249, .500, 1.001 at shapes 1/4, 1, 4, with accuracy contributions .625, .500, .625. These have exact-to-printed-precision arithmetic checks using the stated generating parameters.

**Not reproduced:** Table 2 accuracy LRT p values .029 and .023; threshold LRT p values .081 and .013; accuracy SEs 1.5 and 3.9; threshold SEs 2.1 and 2.3. The paper does not print full/constrained maximized log likelihoods or the full fitted covariance matrix. A Wald calculation from the estimate and SE would test a different statistic. Printed slopes and SEs above serve as inputs, not independently reproduced estimates.

**FIT:** Table S8 contains study counts, but they are Cochrane review data. The task explicitly excludes Cochrane data from independent recomputation, so no FIT fit, leave-one-out run or design-specific simulation was performed.

**IPG:** Section D.2 specifies exact-binomial interval inversion up to n=4000, keeping at most 12 candidates per coordinate ordered by n then count, a prevalence restriction of .02 to .95, and minimum total count selection. The supplied text does not contain the **42 sensitivity triples (estimate, lower, upper), 42 specificity triples, or the reconstructed TP/FN/FP/TN tables**. Therefore neither reconstruction nor any IPG review fit can be reproduced offline. Rounded Table S9 model parameters do not replace the counts. No input counts were guessed. Maximum-count endpoint results were not checked.

## Independent computation and test record

**Checked on 2 synthetic count datasets against independent R 4.6.0 recomputation**, with 20 and 32 studies. Both 9- and 15-node JavaScript fits were checked against R's 15-node results: full and both constrained log likelihoods, both LR statistics/p values, and Deeks slopes/SEs/p values matched within absolute 1e-6. This is four JavaScript fits on two datasets, not four independent datasets. Four fixed-parameter likelihood evaluations (two datasets times two quadrature orders) also matched R within 1e-6. Fitted parameter vectors and fitted covariance matrices were not separately compared entry by entry; delta-method shape/covariance propagation has an algebraic unit contract.

**Checked on 24 cases against R `pt`** for LR statistics 0, .1, 1, 4, 10, 100 and k=3,10,23,42: p values matched within 1e-11. Table 1 definitions passed. All Table 2 summary checks listed above passed at their expressly stated rounding scope. The three synthetic generating values in Table S1/C.2 matched to the printed precision.

| Synthetic dataset | Full log likelihood (R) | Accuracy LR; p (R) | Threshold LR; p (R) |
|---|---|---|---|
| 20 studies | -194.2094231611 | .9315746926; .3472434842 | 3.3552511543; .0835922453 |
| 32 studies | -338.0537258060 | 3.1314839755; .0869590008 | 4.1167699493; .0514154808 |

Both R `nlminb` full fits returned convergence code 0; subsequent numerical gradient maxima were 7.2e-9 and 1.4e-8. These values are synthetic numerical checks, not research findings.

**Fail-first:** an in-memory mutation changed only the LRT reference from k-2 to k-1. For k=3 and D=4 it returned .18350341907226994 instead of R's .2951672353008664; the dedicated assertion exited 1 as intended. The unchanged engine passed that same oracle, and the permanent suite includes the mutation check. Scratch evidence: `.codex-scratch/fxW13/fail-first.cjs` and `fail-first.log`; production source was never left mutated.

The first unmodified unit run passed 14 and failed 1: an overlong BFGS trial caused quadrature mode nonconvergence. After adding explicit trial rejection/backtracking, the second run passed all 15. No tolerances were relaxed. The initial slow R attempt was interrupted; vectorized evaluation completed the replacement run. R emitted startup locale warnings, but exited 0 and produced the reference artifact.

Final serial verification, 30 December 2026:

| Command | Outcome |
|---|---|
| `Rscript validation/dta-small-study-lrt/reference.R` (installed R 4.6.0) | PASS; 2 datasets and 24 reference-distribution cases generated |
| `node --test --test-concurrency=1 hub/shared/tests/unit/dta-small-study-lrt.test.mjs` | PASS: 15 tests, 0 failures/skips |
| `python scripts/lint_repo.py` | PASS: 329 shipped assets clean; two existing non-gating inline-math notes |
| `python -m pytest -q -p no:cacheprovider tests/test_readme_mojibake.py tests/test_gen_app_readmes_preserve.py tests/test_hub_groups.py tests/test_hub_sw.py` | PASS: 31 tests; includes README/catalog count contract |

The linter's asset count is its actual command output, not a portfolio count or a project-status claim. No UI E2E was run because no page/UI was changed. No commit, push, network access, .gitignore edit, portfolio-status promotion or Overmind certification was performed.

`reference.R` independently implements the likelihood with base R matrix operations, eigenvalue quadrature, `nlminb`, Newton polishing, `lm` and `pt`. `jsonlite` only writes the checked-in reference artifact. It uses two explicitly synthetic deterministic count datasets, never clinical review counts. No author code or dtametaTMB code is used. Run `Rscript validation/dta-small-study-lrt/reference.R` from the repository root to regenerate `reference.json`.

## Readability and limits

The complete supplied text, including supplementary Sections A-D and Tables S1-S9, was read. Greek variable glyphs, square-root signs and several inequality signs are lost in equations (2.2)-(2.8), the Table 1 null rows, (A.1), the B.2/B.3 display equations and (C.1). Literal original symbol names cannot be read. The implemented relationships are recoverable from the labelled bivariate-model prose in B.1, the repeated transformations in Proposition 2.1 and its proof, and the constraint/gradient descriptions in B.2/B.3. The inverse-square-root size scale is explicitly described in the introduction. No unidentified glyph is assigned an extra assumption. The precise integer-rounding operator in the simulation generator's diseased-count definition in C.1 is not readable; the paper's simulation generator and its 80-setting results are not reproduced. Our synthetic fixtures use an explicitly different, documented deterministic design.

No power, type-I-error calibration, publication-bias diagnosis, comparative performance or clinical conclusion follows from these numerical checks. The common-shape model does not cover shape changing with size, and the t-reference remains a finite-sample convention. Two synthetic datasets cannot establish broad optimizer robustness. No global optimum guarantee is claimed.

**R status supplied by the coordinator, not independently verified:** CRAN package `dtametaTMB` has HSROC likelihood-ratio meta-regression; the authors' own code is Python. This adds a standalone JavaScript implementation and local numerical checks for this particular size-trend contrast and reference convention. It does not establish a new statistical capability over that R package, replicate its implementation or compare performance with it.

## Static versus dynamic disclosure

| Item | Static specification/input | Computed output |
|---|---|---|
| Model | Paper likelihood, nulls, bounds, 9/15 quadrature orders | Nodes, likelihoods, fitted parameters and constraints |
| Inference | t(k-2) convention, 95% level, count/numerical guards | LR statistics, p values, covariance, delta SEs and intervals |
| References | Two labelled synthetic designs; printed rounded paper summaries | R-generated JSON; JavaScript comparison results |
| Clinical examples | Printed summary inputs only | No claimed review refits or fabricated clinical tables |

Requested `shared/poisson-tte.js`, its unit test/results and `shared/ce-meta.js` were absent from this checkout, available local git history and direct sibling worktrees. Available beta-binomial and DTA-Copas library conventions and location-scale-LRT tests/results were inspected instead. `tests/lint_repo.py` is absent; the repository's actual linter is `scripts/lint_repo.py`.
