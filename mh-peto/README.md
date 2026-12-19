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

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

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
