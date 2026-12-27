# Proportion MA

Meta-analysis of single proportions using logit, Freeman-Tukey double-arcsine, and raw proportions, with back-transformation to the probability scale where needed.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Semicolon- and tab-delimited CSV imports are rejected in the upload widget, including when metadata headers contain commas, while preserving the current input, analysis and Undo history. The precision note uses adaptive decimal places near 100%; the results table still uses one decimal and JSON/CSV retain full precision. Study square edges are clipped to the selected plot range. Label sizing still uses a character-count heuristic, so unusually wide labels can be clipped.

The [E2E matrix](../hub/shared/tests/proportion-ma-e2e.spec.mjs) covers three transforms (logit, Freeman-Tukey, raw) × five estimators (PM, DL, REML, ML, FE): 15 combinations. It compares rounded display strings with the recorded R references; it does not establish agreement at 1e-9. The historical reference environment is recorded in that spec and is not revalidated by the display checks. Undo is covered; there is no Redo control or test.

Thousands-separated counts are not reliably refused by the textarea parser: `3, 12,500, Smith` is interpreted as `3/12`, with label `500` and an extra-field warning. The E2E test records this existing misreading; it does not establish safe rejection. Enter counts without thousands separators.

Clipped pooled confidence limits are marked with arrows in the forest plot and its exports. Clear all empties the analysis input and CSV paste box, updates the URL to an explicit empty input, and removes the saved draft. Subsequent autosave may save the empty inputs and current settings, but not the cleared study data. Undo retains its separate in-page analysis snapshot. Each Run analysis and each change of transformation or estimator is one Undo step back to the inputs of the run before it.

Live: https://mahmood726-cyber.github.io/allmeta/proportion-ma/

Binomial-normal GLMM pooling is available in the separate extras section, alongside the existing transformed-scale analysis. See [the GLMM protocol and validation scope](validate/README-plus.md) for live R fitting, explicit refusals, JSON export and the two validation tiers. The browser/native comparison retains documented cross-build failures; see the validation scope for the exact exceptions contract.

## Single rates and single means

The panel "Single rates and single means" (`single-arm.js`) pools one-group outcomes that are not proportions, from
its own data box, as `meta::metarate` and `meta::metamean` do by inverse variance:

- incidence rates from events and person-time: raw (IR), log (IRLN, meta's default), square root (IRS) and
  Freeman-Tukey (IRFT), with normal or exact Poisson study intervals and rates shown per 1 to 100,000 units of
  person-time;
- means from n, mean and SD: raw (MRAW) and log (MLN), with t or z study intervals (a study with n = 1 gets the
  normal interval, as meta gives, and a note says so).

It gives the common and random-effects estimates back-transformed to the natural scale, Q, I², H, tau² (REML, DL,
PM, ML, HE, SJ, HS, EB), classic or Hartung-Knapp interval, the prediction interval, a per-study table with
weights, the R call and a CSV. Unreadable lines are listed and nothing is pooled until they are fixed. The
proportions analysis above is not changed, and the panel is not part of the saved draft.

Checked against meta 8.3-0 (R 4.5.1, metafor 4.8-0) with `validate/single-arm-reference.R` on 70 data sets (the
arms of `smoking`, `dat.hart1999`, `dat.nielweise2008`, `dat.normand1999`, `Fleiss1993cont` and 60 seeded simulated
sets with 1 to 60 studies), 6 measures × 8 tau² estimators = 1,696 fits
(`hub/shared/tests/unit/b1-proportion-single-arm-r.test.mjs`). Study estimates and intervals (normal, t and exact
Poisson), common-effect results, Q, I², H, back-transformed values, and tau² with every random-effects line for
DL, HE, SJ and HS agree to 2e-11 (relative). For REML, ML, PM and EB the page and R agree to 9e-6; the difference
is R's stopping rule (remaining Newton step of the likelihood: page below 1e-13 of tau², R up to 1.3e-6). In 2 ML
fits (one data set, raw and log mean) metafor returns tau² = 0 although the likelihood is higher at the page's
positive value (log-likelihood −19.80 against −21.78 for the raw mean), and in 1 REML fit R stops with "Fisher
scoring algorithm did not converge" where the page gives the estimate at the optimum.

I² convention: the page shows the Q-based I² (100·(Q−df)/Q, as `meta::metaprop`) and says so beside the number. `metafor::rma` reports a τ²-based I² by default; on dat.pritz1997 (logit) it is 56.35 (DL, common-effect, same as Q-based), 57.95 (PM), 56.56 (REML), 51.78 (ML) against Q-based 56.35 (R 4.5.1, metafor 4.8-0; `validate/i2-convention.R`).
