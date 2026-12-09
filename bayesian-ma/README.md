# Bayesian Meta-Analysis

Conjugate Normal–Normal Bayesian random-effects meta-analysis with a plug-in (Paule–Mandel) between-study variance — empirical Bayes, no MCMC. Produces the posterior mean and 95 % credible interval (with a k&lt;10 caveat that the plug-in CrI is too narrow).

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/bayesian-ma/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Closed-form conjugate posterior.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the allmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->

# Full Bayesian (integrate over tau)

The third optional panel, **Full Bayesian (integrate over tau)**, fits the full
Bayesian random-effects model of the R package bayesmeta instead of plugging in
one tau value: the posterior is integrated over the heterogeneity SD tau under a
chosen prior (half-normal, half-Cauchy, half-Student-t, uniform(0, upper),
exponential, log-normal, Jeffreys (Tibshirani; improper), DuMouchel,
conventional) with a flat or normal prior on the overall effect mu. It reports
the marginal posteriors of tau and mu and the posterior predictive for a new
study (mode, median, mean, SD, equal-tailed and shortest credible intervals),
shrinkage estimates for each study, and Bayes factors for tau = 0 and mu = 0
(proper priors only). Moments that do not exist (heavy-tailed posteriors) are
shown as infinite and improper posteriors are refused. The plug-in result in the
main panel is unchanged. Engine: `bayes-full.js` (Gauss-Legendre quadrature in
log tau).

`tests/bayes-full-reference.R` is an independent base-R reference
(`integrate()`/`uniroot()`/`optimize()`, run in webR R 4.5 with metafor 4.8)
that writes `tests/fixtures/bayes-full-reference.json` (6 datasets incl. k = 2,
k = 3, BCG and Normand 1999; 9 tau priors; flat and normal mu priors).
`tests/bayes-full.test.cjs` checks the engine against it to 1e-6 (relative to
max(1, |R|)). `tests/bayes-full-bayesmeta-pc2.R` compares the same fixture with
`bayesmeta::bayesmeta()` on a machine where bayesmeta is installed.
