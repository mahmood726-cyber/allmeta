# MH / Peto Pooling

Mantel-Haenszel (OR, RR, RD) and Peto one-step odds-ratio pooling for binary outcomes, following the
conventions of metafor `rma.mh` / `rma.peto`: the pooled estimates use the counts as entered, with no
continuity correction. Per-study OR/RR add 0.5 to every cell of a table with a zero (display only).
meta::metabin's default (`MH.exact = FALSE`) adds 0.5 inside the MH estimate, so its result can differ. For OR and
RR, `metabin(..., method = "MH", MH.exact = TRUE)` matches the page; for RD the estimate matches but meta's MH variance
differs from metafor's, so the SE and p differ.

What the page shows:

- MH and Peto pooled estimates with 95% CI, z and p; an estimate that cannot be computed (for example
  no events in one group in every study) is shown as "not estimable" with the reason.
- Cochran's Q, I² and H² for each method; for the odds ratio, the Cochran-Mantel-Haenszel test,
  Tarone's test and the Breslow-Day test, as printed by metafor `rma.mh(..., add = c(0.5, 0), to = c("only0", "none"),
  drop00 = c(FALSE, FALSE), correct = FALSE)` and `rma.peto(..., add = 0, to = "none", drop00 = TRUE)`. These are not
  metafor's defaults: with its defaults (`drop00 = TRUE`, `correct = TRUE`) rma.mh gives the same pooled estimate but a
  different Q, I² and H² on data that include a table with no events (or only events) in both groups, and a
  continuity-corrected Cochran-Mantel-Haenszel test.
- Rare-event conventions side by side: MH without correction (metafor), MH as meta::metabin computes it by
  default, Peto, and an inverse-variance fixed effect with 0.5 added to zero-cell tables, with a flag when
  they disagree on significance or differ by more than 10%.
- One-click leave-one-out: MH (and, for the odds ratio, Peto) re-pooled with each table omitted in turn, with
  estimate, 95% CI, p and I², a flag when an omission moves p across 0.05, and a full-precision CSV.
- Per-study table, forest plot (with x-axis) and L'Abbé plot; a separate DerSimonian-Laird fragility index. Forest intervals that cross the displayed axis limits have truncation arrows, including pooled diamonds. The label column uses rendered SVG text bounds; labels longer than 48 characters are elided with the full text in a tooltip. These markings and labels are retained in SVG downloads.
- Input checking: every line is either used or listed with its line number and reason (non-integer,
  negative, events larger than total, wrong number of values). Nothing is dropped or rounded silently.
- "Export self-checking R script": a .R file with the data, the matching `rma.mh` / `rma.peto` calls
  and the page's numbers; running it in R prints a PASS/FAIL comparison at 1e-9.
- "Validate this analysis in R" (webR, in the browser) and an offline replay of the published validation.
- Random-effects model (optional panel, `random-effects.js`): the random-effects lines of
  `meta::metabin(event.e, n.e, event.c, n.c, sm, method = "MH", method.tau, method.random.ci, prediction = TRUE)`
  with meta 8.3's defaults, for OR, RR or RD: estimate, 95% CI (classic z or Hartung-Knapp), p, tau², tau, I², H,
  Q and the prediction interval, with the R call and a CSV. The per-study estimates follow meta (0.5 added to every
  cell of a table with a zero cell; tables with no events in either group left out for OR and RR, and tables with
  events in every participant of both groups left out for OR; every table kept for RD), tau² comes from
  `shared/ma-core.js` (REML default; DL, PM, ML, HE, SJ, HS, EB), and DL centres Q on meta's Mantel-Haenszel
  estimate (`Q.Cochrane = TRUE`). The common-effect results above are unchanged and keep the metafor conventions.
- Events with person-time (optional panel, `person-time.js`): what `meta::metainc(event.e, time.e, event.c, time.c)`
  gives, from its own data box (label, events 1, person-time 1, events 2, person-time 2). Incidence rate ratio
  (Mantel-Haenszel, Cochran or inverse variance), incidence rate difference (Mantel-Haenszel or inverse variance)
  and the square-root transformed rate difference (inverse variance); Q, I², H, tau² (REML default; DL, PM, ML, HE,
  SJ, HS, EB), random-effects estimate with classic z or Hartung-Knapp interval, prediction interval, per-study
  table with weights, the Mantel-Haenszel test of equal rates (as `metafor::rma.mh`, with and without the 0.5
  correction), the R call and a CSV. A study with no events in either group is kept, as metainc keeps it, and the
  panel says what that does to a rate ratio; one tick leaves such studies out. Unreadable lines are listed and
  nothing is pooled until they are fixed.

Part of the [Ahmadmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/mh-peto/

## Validation of the v2 additions

Heterogeneity, CMH/Tarone/Breslow-Day, leave-one-out and the conventions table are checked against native R
(metafor 5.2-1 `rma.mh`/`rma.peto`/`leave1out`, meta 8.5-0 `metabin`) on the full archive corpus (1,008
configuration-measures): 120,000/120,010 checks pass, with 10 documented failures where meta::metabin itself stops
(REML tau² non-convergence) and 0 unexpected. The paper's 68,461-check replay is unchanged (68,461/68,461 before and
after). See [validate/README-plus.md](validate/README-plus.md).

## Validation of the random-effects panel

`hub/shared/tests/_mh_random_gen.mjs` runs meta 8.3-0 `metabin(..., method = "MH", method.tau, method.random.ci =
c("classic", "HK"), prediction = TRUE)` (R 4.5.1, metafor 4.8-0, webR; metafor control threshold/tol 1e-12) on all
252 configurations with at least two tables of this page's corpus (55 metadat datasets) × OR/RR/RD × 8 tau²
estimators: 6,046 fits, 12,092 random-effects lines with the classic and Hartung-Knapp intervals
(`hub/shared/tests/unit/b1-mh-peto-random.test.mjs`). Given R's tau², every line agrees to 1e-13. End to end, DL, HE,
SJ and HS agree to 1e-13. The iterative estimators agree to 5e-8 (REML, ML, PM, EB), except for 2 ML fits where
metafor stops at a lower likelihood. metabin stops in 2 REML fits ("Fisher scoring algorithm did not converge"). In
all 4 of these cases the page gives the estimate metafor itself reaches with `stepadj` or `tau2.init`.

## Validation of the person-time panel

`validate/person-time-reference.R` runs meta 8.3-0 `metainc()` and metafor 4.8-0 `rma.mh(measure = "IRR" / "IRD")`
(R 4.5.1) on 40 data sets: `smoking` and `lungcancer` (meta), `dat.hart1999` and `dat.nielweise2008` (metadat) and 36
seeded simulated sets with 1 to 60 studies, zero counts and studies with no events at all; each also without its
no-event studies. 6 measure and method pairs × 8 tau² estimators = 2,352 fits, saved in
`validate/person-time-reference.json` and compared in `hub/shared/tests/unit/b1-mh-peto-person-time-r.test.mjs`.
Study estimates, Mantel-Haenszel, Cochran and inverse variance common-effect results, Q, I², H and the
Mantel-Haenszel test agree to 4e-13 (relative); so do tau² and every random-effects line for DL, HE, SJ and HS.
For the iterative estimators (REML, ML, PM, EB) the page and R agree to 8e-6 on tau² and 6e-6 on the intervals; the
difference is R's stopping rule. At the page's tau² the remaining Newton step of the (restricted) likelihood is below
1.4e-13 of tau²; at R's it is up to 1.4e-6, and in 52 fits R stops at a positive tau² below 1e-11 where the optimum
is exactly 0. Where one group has no events in any study R prints an infinite or missing Mantel-Haenszel rate ratio;
the page refuses and says why.
