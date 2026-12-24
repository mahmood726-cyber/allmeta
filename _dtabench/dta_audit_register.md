# DTA package audit register (pasted by Mahmood, 24 Dec 2026 12:59Z)

Source: another chat's audit of mada 0.5.12, bamdit 3.6.0 and diagmeta 0.5-1, pasted into the project
chat by Mahmood. Saved verbatim below. Row ids used by the reproduction thread: M1-M30 (mada),
B1-B21 (bamdit), D1-D8 (diagmeta).

---

Noted — I'll include methodology problems as well as code defects, and label which is which.
I found 59 problems across the three packages: 30 in mada, 21 in bamdit and 8 in diagmeta. I ran everything listed unless it is marked "by reading". "All" is not guaranteed: mada and bamdit were read line by line, but in diagmeta the 1,300-line plot function was only exercised, not read in full.
Versions tested were mada 0.5.12, bamdit 3.6.0 and diagmeta 0.5-1, taken from the GitHub CRAN mirror because CRAN itself was blocked here. I could not confirm these are the newest releases.

## mada 0.5.12

### Wrong numbers

1. `madauni(method="MH")` pools continuity-corrected ratios with uncorrected weights whenever any cell is zero. On `AuditC` the pooled DOR is 17.9; the true Mantel-Haenszel value is 29.5 (metafor agrees).
2. The MH variance for the DOR uses `F` (R's `FALSE`) where `FF` was meant. Variance is 0.00715 instead of 0.00754.
3. The MH "Cochran's Q" is computed on the raw ratio scale with MH weights. `AuditC` gives Q = 4177, p = 0.
4. For `madauni(method="DSL")`, Q is recomputed with random-effects weights, so Q and I² are deflated. `AuditC` reports Q = 19.7 and I² = 34%; the correct values are 52.3 and 75%.
5. The Q-profile interval for tau² in `summary.madauni` adds tau² to the variances twice and never re-estimates the mean. Lower limit is 0 where metafor gives 0.17.
6. The Zhou and Dendukuri I² in `summary.reitsma` uses squared standard errors of the fixed effects instead of the between-study variances. It also uses TP+FP and TN+FN as the group sizes. `AuditC` reports 40%; with the intended inputs it is about 84%.
7. In meta-regression the same I² takes the first two coefficient rows, which are the sensitivity intercept and a sensitivity covariate. It is still printed.
8. `AUC.default` divides the trapezoid sum by n instead of n-1 and ignores grid spacing. A curve identically equal to 1 gives 0.990; on a 50-point partial grid it gives 0.98. This feeds the AUC and partial AUC in `summary.reitsma`.
9. `confint.reitsma(parm=...)` returns wrong values. Asking for the false-positive-rate intercept returns (1.44, -1.61), which are the two lower limits.
10. `forest(..., subset=)` subsets estimates but not intervals. Study 3 is labelled "0.65 [0.72, 0.91]", which is study 1's interval.
11. The `phm` goodness-of-fit test prints df = 2 but computes p with k-2 df. `AuditC` shows p = 0.32; with the printed df it would be 0.001.
12. `AUC.phm` returns its confidence limits reversed (0.955 under "2.5 %", 0.891 under "97.5 %").
13. `rsSROC` with the default `lambda` rounds already-corrected counts and then corrects them again. Lambda is 0.620 instead of 0.639 on `AuditC`.
14. The "modified jeffreys" interval is inverted when x = 0: (0.308, 0.217) for 0/10.

### Broken or ignored features

15. `madad(suppress=FALSE)` returns `NULL` for both equality tests, because `switch()` is given a logical.
16. `subset` is accepted and ignored by `reitsma` and `phm`.
17. `reitsma(TP=, FN=, FP=, TN=)` without `data` fails with "object 'X' not found".
18. HSROC parameters are computed in `summary.reitsma` but dropped from the result, so that block never prints.
19. `reitsma(method="fixed")` sets logLik df to 5 instead of 2, so AIC and BIC are wrong, and `summary()` crashes.
20. A meta-regression with one covariate is labelled "meta-analysis".
21. `anova.reitsma` has its same-data checks inside an unreachable block; it compared fits from two different datasets without complaint.
22. `print.madad` crashes with 3 or fewer studies, or when sensitivities are all equal.
23. `forest.madauni` breaks if a global variable called `snames` exists, and `snames=` cannot be passed.
24. `phm` with custom column names gives NaN partial AUC; `plot.phm` fails on matrix input and ignores `level` (by reading).
25. `madad(method="witting")` resets the user's random seed.
26. Smaller defects:
   * `correction.control="single"` stores a vector that is then printed as the correction.
   * A mistyped `correction.control` in `madad` silently applies no correction.
   * `plot.reitsma` fails when all false positive rates are equal.
   * `forestmada` rejects `subset=c(3,5)` because it is not integer.
   * `phm` always reports its data name as "x".
   * The `mcsroc` generic is overwritten by a plain function.
   * `predv_d` and `predv_r` fail on matrix input.
   * `predv_d` fails with a beta-distribution error if the prevalence SD is too large.

### Methodology

27. `reitsma` fits a normal-normal model on corrected logits, not the binomial-normal model. This is known to bias estimates with sparse data or accuracies near 1.
28. The default `correction.control="all"` adds 0.5 to every study if any one study has a zero cell.
29. `predv_d` and `predv_r` with `zb=FALSE` draw sensitivity and specificity as independent betas, discarding their correlation. Prevalence uncertainty comes from the interval for the mean, ignoring heterogeneity.
30. The `phm` interval for the variance is a Wald interval that goes below zero (-0.0013 on `AuditC`).

## bamdit 3.6.0

### Wrong numbers

1. `bsroc` with `re.model="DS"` uses `mu.D` as the intercept, but the model centres on `mu.S`, so the intercept should be `mu.D - B*mu.S`. The curve misses the summary point: 0.799 against a pooled sensitivity of 0.774 on the telomerase data. With the corrected intercept it matches exactly.
2. The same data give AUC 0.878 under "DS" and 0.790 under "SeSp". Part is item 1; part is that the two curves are different regressions (D on S, versus sensitivity on specificity).
3. `plotcredibility` never uses the posterior. A variable-name slip makes it fit the ellipse to the observed study points, so plots from two different models were identical. Any zero cell makes the contours NaN.
4. With `split.w=TRUE`, predictions divide the variance by the weight where the likelihood multiplies. The 95% width of predicted logit sensitivity was 2.03 against 2.68 from the likelihood's own definition.
5. `sd.mu.D` and `sd.mu.S` are passed as 1/sd² to JAGS `dlogis`, which expects an inverse scale. Setting sd = 2 gives a prior SD of 7.2. The default of 1 gives 1.81.
6. The correlation is `tanh(z/2)`, not the Fisher transform. The default prior SD on the Fisher scale is 0.35, not the documented 0.71.
7. The split-weights "DS" models use a normal prior on the means; every other variant uses a logistic (by reading).

### Broken or ignored features

8. `n.1.new` and `n.2.new` are hard-coded to 50. With 1000 requested, predicted counts never exceeded 50.
9. `bsroc` ignores `lower.auc` and `upper.auc`. The full range is [0.001, 0.999], not the [0, 1] the ChangeLog states, and the default is the partial AUC.
10. `bsroc` requires exactly three values in `level`; two gives "subscript out of bounds". It also returns nothing.
11. `re="normal"` with `df.estimate=TRUE` silently switches to the t model and then fails to compile.
12. `r2jags=FALSE` ignores `nr.burnin` and `nr.thin`, and passes initial values for "DS" nodes to the default "SeSp" model. `print` returns NULL and `summary` crashes.
13. `summary.metadiag` prints an empty "Degrees of freedom" line and returns NULL.
14. `plotw` plots w under the label "Variance inflation factor (1/w)". With split weights under "DS" the facets say TPR and FPR but hold the D and S weights.
15. `plot.metadiag` shows a shuffle of the first 500 draws, not a sample of all draws.
16. The generic's default is `re.model="DS"` and the docs say the same, but the method's default, which is what runs, is "SeSp".
17. The ChangeLog announces `forest_plot_sesp()`, which is not in the package.
18. Each fit leaves a text connection open.

### Methodology

19. The AUC table drops draws with |B| ≥ 0.99, while the plotted curve uses all draws. For "SeSp" the filter serves no purpose.
20. Parametric predictive contours assume normality on the link scale, which is a poor fit for the heavy-tailed models.
21. "Probability of outlier" is P(w > 0.99), which is about 0.59 a priori at df = 4.

## diagmeta 0.5-1

The delta-method variance for the optimal cutoff and the coefficient covariance matrix both checked out against numerical derivatives. All eight plot types ran.

1. A single NA count aborts the fit with "0 (non-NA) cases".
2. In the fallback iteration, the warning handler refers to `w` where the argument is `wa`. It would fail with "object 'w' not found" (by reading; not triggered).
3. `lambda` has no upper bound. `lambda=1.5` is accepted and returns NA. A valid `lambda=0.9` also returned NA.
4. The non-convergence message recommends `distribution = "normal"`; the argument is `distr`.
5. `ipd2diag` applies every observed value as a cutoff to every study. In a three-study test, 119 of 183 rows had an empty test-positive or test-negative group. NAs propagate silently.
6. The within-study variance is `k / sum(weights)` with k the number of studies (29) and the sum over all study-cutoff rows (150). If a mean variance was intended, it is about five times too small. I could not check this against the paper, so treat it as a query.
7. `V <- cov(varcor)` takes the covariance of a covariance matrix. It is never used.
8. Methodology:
   * Intervals for sensitivity, specificity and the curve leave out the between-study variances.
   * The AUC "interval" is the area under the pointwise bands, not an interval for the AUC.
   * The logistic model gives no interval for the optimal cutoff.
   * 0.5 is added to every cell regardless of zeros.

The reproduction scripts are in the workspace. I can turn this into a document, or draft issue reports for the three maintainers, if you want either.

---

# Second pass (pasted by Mahmood, 24 Dec 2026 13:31Z): 12 more rows, 71 in all

Row ids: M31-M34 (mada; M33a-e bullets), B22-B25 (bamdit; B24a-b), D9-D12 (diagmeta; D11a-c). Saved verbatim.

The second pass found 12 more problems, bringing the total to 71. The most serious are wrong Mantel-Haenszel standard errors in mada, a wrong pooled specificity in bamdit's cloglog model, and a wrong confidence interval in diagmeta's equal-variance normal model. Numbering continues from the first list; everything was run unless marked "by reading".

## mada 0.5.12

31. The MH variances for the likelihood ratios are wrong; the code sums the wrong cells. On the 12 zero-free `AuditC` studies the point estimates match metafor, but the positive LR's standard error is 0.065 against 0.028, and the negative LR's is 0.011 against 0.060.
32. `plot.reitsma(predict=TRUE)` on a meta-regression fails with "non-conformable arrays".
33. Several inputs fail with cryptic errors instead of a clear message:
   * An NA count gives "missing value where TRUE/FALSE needed".
   * An NA covariate gives "subscript out of bounds".
   * `correction.control="none"` with a zero cell gives an mvmeta pattern error.
   * `sroc()` on a meta-regression gives "invalid argument to unary operator".
   * `mcsroc` with a small `lambda` gives "'delta' must be finite".
34. Methodology, quantifying items 27 and 28: on `AuditC`, `reitsma` gives a pooled sensitivity of 0.891, where a binomial mixed model (lme4) gives 0.925. On simulated sparse data with a true sensitivity of 0.961, the binomial model gave 0.958 and `reitsma` gave 0.920. `reitsma` matches metafor exactly on identical inputs, so the gap comes from the model and the correction, not the fitting.

One suspect cleared: `phm(hetero=FALSE)` returns theta 0.0046 on `AuditC` (AUC 0.995), which looked like a bug but is the true maximiser of its likelihood.

## bamdit 3.6.0

22. With `link="cloglog"` and `re.model="SeSp"`, pooled and predicted specificity are wrong. The code applies the inverse link to `mu.Sp`, but cloglog is not symmetric. The telomerase data give 0.9998; the model implies 0.888, and the observed pooled value is 0.868. The "DS" parametrisation gives 0.868.
23. `nr.chains=1` fails with "2 or more parallel chains required". `nr.iterations` no larger than `nr.burnin` fails with "n.iter must be a positive integer", because the count includes burn-in, contrary to the docs.
24. Two input-handling problems:
   * `two.by.two=TRUE` fails on a matrix.
   * A TP/FN/FP/TN table passed without `two.by.two` is silently read as tp, n1, fp, n2 whenever TP ≤ FN. A test set returned pooled sensitivity 0.444 where the truth was 0.308.
25. `plotsesp` drops the histogram bars at 0 and 1, which matters when specificity sits near 1.

## diagmeta 0.5-1

9. With `distr="normal"` and `equalvar=TRUE`, the gradient for the optimal cutoff is wrong, so its confidence interval is wrong. On `Schneider2017` the package gradient is (1.34, -0.34, 2.43) and the numerical one is (-0.39, -0.39, -2.43). The interval is 18.7–26.5 where the correct one is 19.4–25.6. The unequal-variance case is correct.
10. Methodology: with `equalvar=TRUE`, models "DS" and "CIDS" give AUC 0.54 and 0.51 on `Schneider2017`, against 0.76–0.81 for the other six. The fixed group effect collapses to near zero while a random group-by-cutoff slope absorbs it. These fits also have the lowest AIC (370 against 663 for the default), so AIC selection would pick them.
11. Plot defects:
   * The SROC ellipse is fixed at 95% whatever `level` was (by reading).
   * The Youden plot's axis is fixed at 0 to 1, hiding 3 of 150 study points.
   * Each study's line is redrawn once per row (by reading).
12. Zero or negative cutoffs with `log.cutoff=TRUE`, and `incr=0` with a zero cell, fail with low-level errors. Duplicate study-cutoff rows are accepted silently.

Checks that passed: the optimal cutoff equals the numerical maximiser of the weighted Youden index for both distributions at lambda 0.5 to 0.7, and all 32 model combinations run. I have now read the plot function apart from its last repeated block.
