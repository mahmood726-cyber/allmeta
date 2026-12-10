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
(proper priors only), computed on the log scale (log BF is shown too; BFs
below 1e-4 or above 1e4 are printed in scientific notation, also beyond the
double range). Under a flat (improper) mu prior the tau = 0 Bayes factor is
still shown, with a visible note that it depends on the improper prior's
constant cancelling between H0 and H1 and that bayesmeta does not report it
(bayesmeta returns NA). Whether a posterior mean or SD exists is decided analytically
from the tau prior's tail and k (p(tau | y) ~ tau^-b); one that does not exist
is shown as "does not exist" with the reason (the engine returns null), never as
a number from a truncated integral. Improper posteriors are refused. The plug-in result in the
main panel is unchanged. Engine: `bayes-full.js` (Gauss-Legendre quadrature in
log tau).

`tests/bayes-full-reference.R` is an independent base-R reference
(`integrate()`/`uniroot()`/`optimize()`, run in webR R 4.5 with metafor 4.8)
that writes `tests/fixtures/bayes-full-reference.json` (6 datasets incl. k = 2,
k = 3, BCG and Normand 1999; 9 tau priors; flat and normal mu priors).
`tests/bayes-full.test.cjs` checks the engine against it to 1e-6 (relative to
max(1, |R|)). `tests/bayes-full-bayesmeta-pc2.R` compares the same fixture with
`bayesmeta::bayesmeta()` on a machine where bayesmeta is installed (pc2,
bayesmeta 3.5). It does not count the flat-mu tau = 0 Bayes factor NA as a
failure ("bayesmeta declines: improper mu prior"); compares the shortest tau
interval at 1e-4; compares the mu and predictive SDs with the exact variance
rule (var(mu) = E[s2(tau)] + var(m(tau)), var(pred) = E[tau^2] + var(mu))
integrated on bayesmeta's own tau posterior, printing bayesmeta's grid values
as info; scales mu and predictive tolerances by the posterior SD; and lists two
known bayesmeta errors ("the integral is probably divergent": k2 jeffreys flat,
retried with looser settings; normand1999 uniform normal, unconfirmed). Exit
status 1 only on genuine failures.
`tests/bayes-full-edge-reference.R` (base R, webR) writes
`tests/fixtures/bayes-full-edge-reference.json`: log Bayes factors far from 1
integrated on the log scale, and the analytic tail exponents (checked against
the measured log-log slope of p(tau | y)) that decide which moments exist.
