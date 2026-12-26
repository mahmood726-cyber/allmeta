# TruthCert PairwisePro

Pairwise meta-analysis with regional health-economic overlays, evidence grading, and E-value sensitivity. Includes a full E156 submission package.

Meta-regression uses DerSimonian-Laird (DL) residual heterogeneity in Full Analysis and Advanced, independently of the main pooling estimator. Full Analysis uses modified HKSJ inference (`metafor::rma(..., method="DL", test="adhoc")`); Advanced uses Wald z inference. Their standard errors, confidence intervals, and p-values can differ because of these inference choices. The regression checks in `hub/shared/tests/unit/b12-codex-906-full-metareg.test.mjs` compare all 13 active engine builds with local R/metafor.

Those numerical comparisons cover varying moderators. For constant moderators (including equal sample sizes), Full Analysis refuses regression with “Covariate must vary between studies” and reports no slope or residual heterogeneity. This differs from metafor, which drops the redundant predictor and fits an intercept-only model. The same suite checks this refusal in all 13 engines, including after missing moderators are filtered out.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/Pairwiseai/
