# Bayesian Meta-Analysis

Conjugate Normal–Normal Bayesian random-effects meta-analysis with a plug-in (Paule–Mandel) between-study variance — empirical Bayes, no MCMC. Produces the posterior mean and 95 % credible interval (with a k&lt;10 caveat that the plug-in CrI is too narrow).

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/bayesian-ma/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Closed-form conjugate posterior.

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the Ahmadmeta release and the relevant method paper(s).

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

Marginal posteriors need not be unimodal (e.g. a normal mu prior that
conflicts with the data). Modes are found as every local maximum of each
marginal density (tau, mu, predictive, shrinkage) on a fine grid (tau: tau = 0
and the quadrature nodes; mu and predictive: 3002 points over
[q(1e-6), q(1 - 1e-6)]), each refined by golden-section search; the global
maximum is the reported mode. With more than one local maximum the page marks
the mode cell "(global; multimodal: see note)" and shows a note listing the
local modes and the highest-posterior-density (HPD) set; the "shortest CrI"
column then holds the shortest single interval, labelled as such when the HPD
set is a union of intervals. `tests/bayes-full-multimodal-reference.R` (base R,
dense grid + `optimize()` around each local maximum, webR) writes
`tests/fixtures/bayes-full-multimodal-reference.json` for a bimodal example
(y = 1, 1.2, 0.9, SE 0.1, mu ~ N(0, 0.3^2), tau ~ half-Cauchy(0.5): local modes
of mu 0.557 and 0.941) and a unimodal control; `tests/bayes-full-multimodal.test.cjs`
checks modes, the HPD union at level 0.5 and the shortest single interval to 1e-6.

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

## R script

"Download R script" repeats the plug-in result. When the full Bayesian panel has been run on the same studies, the
script repeats the panel too, with the same priors and credible level: in base R (Simpson's rule on log tau, always
counted) and with bayesmeta where that package is installed. bayesmeta is not part of the R that runs in the browser,
so there the output says that the panel was not repeated with it. The modes and the shortest intervals of tau, mu and
theta new, and the shortest intervals of the study effects, are checked with bayesmeta only.

bayesmeta finds modes and shortest intervals with absolute tolerances, so its answer depends on the unit of the
outcome. The script runs it on the estimates divided by a power of 2 that brings the median standard error near 0.1,
and multiplies the results back. It compares to 0.002 posterior SDs (SDs to 1%, modes to 0.01 SDs) and states what it
cannot compare: the Bayes factor for tau = 0 with a flat effect prior (bayesmeta gives NA), moments that do not exist,
modes of a posterior with several modes, and a fit that bayesmeta stops.
R works out by itself which means and SDs exist, so one that is missing on the page is reported too.

## Predictive p-values

`ppp.js` provides posterior or prior predictive tests of mu or tau using the
priors selected in the Full Bayesian panel. Deterministic statistics are
numerical quadrature approximations; comparisons with R use tolerances, not
claims of exact equality. Log-normal integration bounds cover the prior mass
and the shifted first- and second-moment tails; narrow priors also scale spacing
to their log SD. Half-normal bounds cover at least exp(-30) to 12 times the
specified scale, as well as the data-based range. Appreciable boundary mass
causes refusal for these priors and for exponential priors. Exponential upper
bounds cover at least 50 inverse-rate scales, including the first two moment
tails. For decreasing proper densities with finite density at zero (including
exponential, uniform and half-t), the lower bound L satisfies L * p(0) <= 1e-14;
it is not inferred from the study SEs alone. Appreciable lower boundary mass
in the posterior or conditional sampling density also causes refusal.
Finite power-tail moments include an asymptotic upper-tail correction,
and variances use centered moments. With a normal effect prior, the power-tail
grid also extends at least 12 log units beyond sqrt(k) times the effect-prior SD
so the integration covers the transition to the eventual posterior exponent.
For a posterior tail proportional to tau^-b, the density per log(tau) must fall
by b-1 log units over the final log unit, within 1e-6, for each observed or
replicated dataset; otherwise analysis is refused. Proper power-tail priors extend the shared
integration and sampling grid to an estimated omitted upper prior mass of at most
1e-12. For half-Cauchy and half-t priors this uses a scale-aware integrated
power envelope that bounds omitted mass even before the grid reaches the tail,
instead of treating the endpoint density as asymptotic. Numerically unresolvable
tails are refused; posterior
summaries are also refused if estimated omitted upper-tail mass exceeds 1e-10.
For all priors, bisected quadrature panels must agree on normalising mass
and centered moments; concentrated posteriors that fail this check are refused
instead of returning an unreliable statistic. Conditional tau sampling given mu
has a separate bisected-grid check of normalising mass and CDF (tolerance 1e-6)
for all priors. Unbounded priors start with a coarser sampling grid and allow
up to five checks, refining between checks; bounded priors retain one check.
For every unbounded prior, including Jeffreys, conditional sampling also refuses
an upper endpoint density in log(tau) above 1e-12 of its grid peak. This is a
conservative boundary check, not a bound on total omitted probability; bisecting
the same interval cannot detect truncation. Extreme separation between the study
SEs and the hypothesised mu can therefore cause refusal rather than automatic
extension of the conditional integration domain.
Unresolved conditional distributions are refused before reporting a p-value.
Both `pppvalue()` and the exported `statisticOf()` check posterior moment existence
analytically and refuse mean or t statistics when the required mean or SD does
not exist.

Empty or numerically unresolved null domains, non-finite simulated values and
blank hypothesised values or missing normal effect-prior means are refused.
Seeds must be safe integers; they are
converted to unsigned 32-bit values before adding the replicate index, so seeds
equivalent modulo 2^32 share a stream. The approximate Monte Carlo SE is
`sqrt(p*(1-p)/n)` for one tail and `2*sqrt((p/2)*(1-p/2)/n)` for the two-tailed
rank rule; the latter accounts for mirroring the smaller tail count and is a
continuous-statistic plug-in approximation (ties and clipping at one can affect it).
Displayed null hypotheses match the sampling domain: `greater` uses parameter
<= value, `less` uses parameter >= value, and `two.sided` uses equality.
The boundary null `tau <= 0` with alternative `greater` is a point null: every
replicate uses tau exactly zero. The CDF statistic at that boundary remains
undefined and is refused.
For one study, Cochran Q is exactly zero for the observed and every replicated
dataset, so its inclusive upper-tail predictive p-value is one.

`tests/ppp.test.cjs` contains ten reference and behavior tests;
`tests/ppp-regressions.test.mjs` adds ten review regressions, and
`tests/ppp-blockers.test.mjs` adds five blocker regressions, and
`tests/ppp-adversarial.test.mjs` adds five regressions for wide log-normal moments,
bounded conditional sampling and seed precision. `tests/ppp-review-1178.test.mjs`
adds eight regressions for unbounded convergence, extreme half-normal scales
and missing effect-prior means, including the mounted panel.
`tests/ppp-bounds-labels.test.mjs` adds ten regressions for extreme exponential,
uniform and half-t priors and null labels for both parameters (48 tests across
those six files).
`tests/ppp-review-tail-q.test.mjs` adds six checks for exact zero Q and
extreme-scale half-Cauchy/half-t sampling and the half-Cauchy posterior median.
`tests/ppp-conditional-moments.test.mjs` covers conditional upper-bound refusal,
moment-existence guards in both APIs, and supported Jeffreys summaries.
`tests/ppp-diffuse-moments.test.mjs` checks effect t statistics and tau means
against independent base-R quadrature with normal effect-prior SDs of 1e12 and
1e20; these require resolving moment tails beyond the probability-mass cutoff.
The eight-case distribution comparison uses 1,500 JavaScript replicates per
case against 60 stored R replicates per case; the separate 4,000-draw tests
check prior spread and heavy-tail sampling.
The numerical regressions use independent base-R quadrature, the analytic one-study half-t
variance and median, the specified log-normal spread and translation invariance.
The blocker regressions also cover zero-heterogeneity point-null draws,
heavy-tail prior/posterior sampling, and refusal of unconverged bounded posteriors.
