# B10 limits: results (21 Dec 2026)

R 4.5.1 under webR, metafor 4.8-0, netmeta 3.4-0, meta 8.3-0. Every number below is from a test in this branch.

## 1. Network meta-interpolation "has not been compared with any R implementation": no longer true

The authors' own code (Harari et al. 2023, `NMI_Functions.R`, github.com/oharari/Network-Meta-Interpolation) was already
the reference on main: 36 seeded datasets with 2, 3 and 4 modifiers (`nmi-r-validation.*`, PR #1057) and the page driven
end to end on 16 networks (PR #1150). New here: the authors' code run on **the authors' own published example data**
(`Example_AgD_NMI.csv` + `Example_IPD.csv`, and the three-modifier files) at their target and at 5 or 6 further targets,
one outside the range of the data (13 targets). Study-level interpolated effect equal to 7.5e-16 relative, SE to 3.5e-13;
the page's network step equals netmeta (common and DL random) on the reference's interpolated contrasts to 3.5e-13
(84 netmeta fits). The authors' own network step is a BUGS model (not deterministic), so that step is compared with netmeta.
Licence note: the authors' files carry none, so the fixture holds only the numbers the page receives, not the files.

## 2. Cross-network "compared with our own metafor formulation, not a package": still true, now stated exactly

No R package implements this estimator (a design offset per contrast estimated from the stream's own residuals). The nearest
published implementations are different models: `crossnma` (Bayesian, JAGS: naive pooling, power-prior down-weighting of
non-randomised studies, bias adjustment by risk-of-bias) and `jarbes`. Neither runs in this environment (no JAGS), and
they would not be expected to agree because the model differs. What exists: the page against an independent metafor
formulation on 240 contrasts (agreement 5e-12, merged), and against metafor's design-offset meta-regression.

## 3. "Each comparison used a small number of fixed inputs, not a corpus": was already 60 to 240 seeded cases; real networks now added

Seeded corpora on main: bucher 200, global inconsistency 60, bayesian-nma 96, multi-outcome 72, cross-network 240, transitivity 60.
New: the 14 real network meta-analyses shipped with netmeta (Baker 2009, Dogliotti 2014, Dong 2013, Franchini 2012, Gurusamy
2011, Linde 2015 response and remission, Linde 2016, Senn 2013, Stowe 2010, Woods 2010, dietary fat, Parkinson, smoking
cessation; binary, continuous and rate outcomes, 4 to 22 treatments, 5 to 124 contrast rows), each turned into contrast
rows by `meta::pairwise` (multi-arm studies keep contrasts against the first arm; every row is its own two-arm study, as
the pages read rows, and as the R reference was run, so the multi-arm correlation is modelled by neither side).

| Page | Reference | Cases | Largest relative difference |
|---|---|---|---|
| bayesian-nma | netmeta (random, DL) effects, SE, tau2, I2; netrank P-score both directions | 14 networks | 4.0e-13 (SUCRA 1.6e-14) |
| nma-global-inconsistency | netmeta + decomp.design: Q total / within / between, df, p | 14 | 4.8e-14 |
| bucher | metafor rma FE per link; netmeta common on the two links | 43 triples (hubs with the most trials; 3+ with a direct A-B trial) | 5.5e-14 (netmeta 7.2e-13) |
| multi-outcome-nma | base-R / metafor reference of the existing script (generalised DL, residual correlation, GLS, rma.mv check) | Linde 2015: response + remission, and + dropout (66 studies, 9 classes, 3-arm studies, missing outcomes) | 4.6e-14 |

No page fault turned up. Not done: gemtc and multinma data sets (CRAN is not reachable here); gemtc's data sets are
already used for the MCMC panel (8 networks).

## 4. "The ranking page's normal approximation is poorest with few trials": already exact, and now quantified

The quick ranking was made exact under its own model in #1050 (SUCRA = netrank P-score, no random draws), and the page has a
full Bayesian MCMC panel (gemtc's model, validated against gemtc's shipped posteriors and the exact normal posterior).
What remains is the **plug-in of tau2**. `ranking-vs-mcmc.mjs` compares the quick ranking with the MCMC panel on the
same contrast rows of the 14 real networks:

| Network | Contrast rows | Treatments | DL tau2 | MCMC tau2 (median SD squared) | Largest SUCRA difference | Same order | Best: quick / MCMC |
|---|---|---|---|---|---|---|---|
| Baker2009 | 53 | 8 | 0.0106 | 0.0044 | 0.016 | yes | Tiotropium / Tiotropium |
| Dogliotti2014 | 23 | 8 | 0.0175 | 0.0326 | 0.029 | yes | Dabigatran 150mg / Dabigatran 150mg |
| Dong2013 | 51 | 6 | 0.0000 | 0.0064 | 0.065 | no | LABA-ICS / LABA-ICS |
| Gurusamy2011 | 12 | 6 | 0.0000 | 0.2306 | 0.031 | no | Antithrombin III / Aprotonin |
| Woods2010 | 5 | 4 | 0.0000 | 0.3084 | 0.059 | yes | SFC / SFC |
| Senn2013 | 28 | 10 | 0.1063 | 0.1075 | 0.004 | yes | rosi / rosi |
| Linde2016 | 124 | 22 | 0.0152 | 0.0115 | 0.009 | no | Placebo / Placebo |
| Franchini2012 | 8 | 5 | 0.0000 | 0.0794 | 0.045 | yes | Pramipexole / Pramipexole |
| parkinson | 8 | 5 | 0.0000 | 0.0791 | 0.046 | yes | 2 / 2 |
| Stowe2010 | 30 | 4 | 0.1491 | 0.1323 | 0.000 | yes | Dopamine Agonist / Dopamine Agonist |
| smokingcessation | 26 | 4 | 0.5891 | 0.4737 | 0.007 | yes | A / A |
| dietaryfat | 11 | 3 | 0.0043 | 0.0098 | 0.004 | yes | 2 / 2 |
| Linde2015_resp | 66 | 9 | 0.0443 | 0.0436 | 0.003 | yes | Placebo / Placebo |
| Linde2015_remi | 57 | 9 | 0.0276 | 0.0217 | 0.017 | yes | Placebo / Placebo |

Largest SUCRA difference 0.065 over all 14 networks; 0.029 or less wherever DL tau2 is above zero (0.031 to 0.065 where it is zero). The orders differ in
Dong 2013, Gurusamy 2011 and Linde 2016 (neighbouring ranks swap). The only network where the two name a different
best treatment is Gurusamy 2011: 12 rows, DL tau2 = 0 where the posterior median is 0.23. That is the few-trials case.
Change made: when the DL tau2 is 0 the quick analysis now says so and points to the MCMC panel (the page already warned
for fewer than 10 contrasts). No new "exact" method was added: the MCMC panel is that method, and a second sampler would
add nothing the R comparison (gemtc) could check.

## 5. Cross-network: "non-randomised studies do not move the estimate": a property of the model; an option added

Under the design-offset model the offset is estimated from the stream's own rows, so its corrected rows sit on the anchor:
the estimate cannot move (shown algebraically in the page note and in the tests). New optional **external bias prior**
(`opts.biasPrior`, four boxes on the page): the bias of a stream is given a mean and an SD from outside the data (a
meta-epidemiological estimate, an elicited value, a sensitivity value). Model: `y_j = mu + b_s + u_j + e_j`, `b_s ~
N(m_s, sd_s^2)` shared by the stream's rows; closed form by Sherman-Morrison on each stream's block; SD 0 takes the bias
as known, a very large SD returns the anchor. Checked against metafor `rma.mv` with the full covariance matrix on 80 contrasts
(effects of order 1e-3 to 1e4; bias SD 0 to 2): 5.7e-16 relative. Default behaviour unchanged. A stream without a given
prior is left out with a warning when another stream has one. This is not a power-prior model and not `crossnma`'s model.

## 6. CINeMA and transitivity "show but do not justify": a reason is now carried and exported

- cinema: a rationale box under every domain; a domain with concerns (some, major, suspected) and no reason is listed
  "Not justified" beside the rating; CSV gains six rationale columns and a gap column (final-rating columns stay last so
  existing consumers keep working); new JSON export of every judgement, its cost under the optional rule, the reason, the
  suggested and final rating and who set it, and the gaps (no timestamp: same judgements, same file).
- transitivity: a judgement table (not judged / no concern / concern) with a reason for every modifier of both screens;
  a flagged modifier or one judged a concern needs a reason to count as justified; judgements survive the re-run on every
  keystroke; JSON and CSV export carry screen numbers, judgement and reason.
Nothing blocks a rating; the gap is shown on the page and in every export. 7 tests (`b10-judgement-rationale.test.mjs`).

## Inherent to the methods (no work done, state as limits)

- Bucher: the two sets of trials must be similar in every effect modifier. A comparison cannot check it; transitivity
  and the global test only screen.
- The global (design-by-treatment) test has little power in small networks (few loops, few trials per design).
- Interpolation (nmi) needs subgroup results for the modifier; many trials do not report them.
- A bias prior (section 5) is only as good as its source.

## Suggested paper wording

Replace the validation-scope sentences with:

> The network pages were compared with R on seeded networks (bucher 200, global inconsistency 60, ranking 96,
> multi-outcome 72, cross-network 240) and on the 14 published networks shipped with netmeta, agreeing to 1e-12
> relative. Network meta-interpolation reproduces the authors' own R code on their simulated datasets and on their
> published example. No R package implements the cross-network estimator; it was compared with an independent
> formulation in metafor, and its optional external-bias form with generalised least squares in metafor (`rma.mv`).
> The ranking page's normal approximation uses a plug-in heterogeneity variance; against the full Bayesian MCMC panel on
> the 14 networks the SUCRA values differ by at most 0.07, by more than 0.03 only where the DerSimonian-Laird
> variance is zero (few trials), which the page now flags.

Keep as limits: "A Bucher comparison assumes that the trials are similar in everything that modifies the effect. The global
test has little power in small networks. Interpolation needs subgroup results that many trials do not report. In the
cross-network model as implemented by default, non-randomised studies change the uncertainty of the randomised anchor,
not its value; an external bias mean and SD can be supplied to let them move it." Drop: the "no R implementation" limit for nmi,
the "small number of fixed inputs" limit, and the "can show but not justify" limit.
