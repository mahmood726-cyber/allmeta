# Geometric SMD (Shi, Zhang, Lin, Kwan, Tong, arXiv:2506.03639, 2025)

Draft, `shared/geometric-smd.js`. Independent implementation from the printed formulas (13), (16)-(19).

## Checked
- Paper example, study 20 (Orgeta 2015; case mean 1.43, SD 0.76, n 134; control mean -0.41, SD 0.04, n 139): at w = 0.5 this gives g = 10.504 with CI (9.35, 11.66); the paper prints 10.5 (9.35, 11.66). Other w values (n-based weights) give different numbers, so w = 0.5 is the paper's setting.
- Usual Hedges g on the same study: 3.44 (3.07, 3.82) as the paper prints (computed by hand, not shipped).
- w = 1 and w = 0 reduce to Glass delta; equal variances reduce to the usual SMD (d exactly; g differs by under 1% because the bias factor differs by design).
- Approximate bias factor (19) within 0.002 of the exact one for v in 10, 20, 30.

## Not reproduced
- Overall pooled estimate in the paper (1.35, CI -0.19 to 2.89, p 0.076) uses a robust-variance random-effects model with Satterthwaite df on all 37 rows; this library only does plain inverse-variance pooling, so no pooled claim is made. The 37-row table comes from a published figure and is not copied here.

## R check
metafor `escalc` has SMD, SMDH (unequal variances, arithmetic) and ROM; effectsize has Hedges g and Glass delta. No geometric weighting found there (CRAN NAMESPACE/function lists, not an exhaustive search). The method is closed form, so R could compute it in a few lines once the formulas are known: the new thing is the estimand and bias correction, not heavy computation.

## Limits
Choice of w changes the numbers a lot when variances differ (on study 20, g is 45.7 at w = 0, 10.5 at w = 0.5 and 2.4 at w = 1; the two sample-size weights give 10.2 and 10.8). The paper's simulations are not re-run here. Do not call it better than other SMDs; it is a different estimand.
