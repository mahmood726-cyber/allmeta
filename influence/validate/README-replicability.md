# Replicability: is the pooled effect carried by more than one study?

The panel "Replicability" on the influence page tests the claim that at least u of the n studies have an effect in the
same direction (Jaljuli, Benjamini, Shenhav, Panagiotou and Heller 2023; R: `metarep::metarep`). For a direction, the
one-sided p-values of all but the u − 1 most favourable studies are combined; the result is the r-value. Without an
assumption on the study effects the combination is the truncated Pearson test (threshold t, default 0.05; t = 1 is
Fisher's / Pearson's test). With a common effect it is the largest one-sided p-value of the inverse-variance pooled
estimate over all subsets of n − u + 1 studies. The panel also gives, with the chosen confidence, the lower bounds on the
number of studies with a decreased and with an increased effect, and the r-value for every u. It uses the studies of the
input box, changes nothing in the main table, and offers the R call and a CSV.

Code: `influence/replicability.js` (`AlmReplicability`). The definition-based r-values are computed in logarithms, with R's
`pnorm` algorithm and an asymptotic series beyond |z| = 37. The headline and CSV retain scientific notation for values
below the floating-point range. The CSV also preserves full-precision natural logarithms in `log_r_value` for the claim,
curve and lower-bound rows; representable probabilities retain their existing precision.

## Check against R

`replicability-reference.R` runs metarep 1.2.1 (from its CRAN source, on `meta` 8.3 objects, R 4.5.1) and writes the
same quantities from the definitions in base R, in logarithms; `replicability-reference-build.mjs` makes
`replicability-reference.json`. 22 data sets: BCG, Normand 1999, Hackshaw 1998, the page example, nine simulated sets
(2 to 12 studies) and nine built to probe ties, mixed directions, null effects and very large z-values.

| Quantity | Calls | Result |
|---|---|---|
| r-value, no assumption (u = 1..n; t = 0.05, 0.5, 1; less, greater, two-sided) | 1,305 | page = definition, 1.1e-13 |
| the same against what metarep prints | 1,269 completed by R | equal in 1,217 (7.6e-14); 52 differ, all explained below |
| lower bounds u_L, u_R (95% and 90%) | 396 | page = definition in all; R differs in 39, stops in 24 |
| r-value, common effect (sets of up to 8 studies) | 225 | identical to metarep and to all subsets written out |
| lower bounds, common effect | 45 | page = definition; R's number is right but see point 5 |

A JavaScript emulation of metarep's statistic (`rValueR`) matches the saved outputs for all 1,269 completed reference
calls (maximum relative error 7.6e-14). It does not run R or check REML refit convergence, so it cannot establish whether
metarep returns a value for new input. The panel and CSV disclose this limitation; the comparison row is named
`emulated_metarep_r_value`, not `r_value_printed_by_metarep`.

Tests: `hub/shared/tests/unit/b1-influence-replicability-r.test.mjs` (17) and
`hub/shared/tests/influence-replicability.spec.mjs` (5). Regression tests in
`influence/tests/replicability-output.test.mjs` cover the rendered headline, downloaded CSV, logarithms for claims,
curves and bounds, and the emulation disclosure for the saved `sim9` REML failure.

## Where the page differs from R, and why

1. **Tied z-values.** metarep picks the studies to combine with `rank(p) >= u`. With two or more equal p-values the
   average rank makes it combine fewer, or more, than n − u + 1 values. 44 of the 1,269 calls differ for this reason. On
   the page's own example (Khan 0.40 / 0.15 and Garcia 0.32 / 0.12 share z = 2.667), u = 7, increased effect: metarep
   prints 0.000196, the definition gives 0.0000072 (27 times smaller). In the set with four equal z-values R prints
   0.000046 where the definition gives 0.00032 (too small, so not on the safe side). Bounds follow: R's bound is lower
   than the definition's in 39 of 372 calls.
2. **"No studies to combine in meta-analysis".** When ties leave no study with a rank of u or more, metarep stops with
   this error (30 calls, 12 bound calls). The r-value exists and the page gives it.
3. **Refit of the worst-case subset.** metarep refits the meta-analysis on the chosen studies only to report it; when
   that REML fit fails ("Fisher scoring algorithm did not converge", 6 calls and 12 bound calls on one simulated set) no
   r-value is returned, although the r-value does not depend on the fit. The browser's emulated statistic remains
   available with a warning that R was not run and REML convergence is not checked.
4. **Very small p-values.** With t = 1 metarep replaces p-values below 1e-40 by 1e-39; with four studies at z = 19 to 22 and one at z = 1
   it prints 5.3e-112 for u = 2 where the value is 4.7e-260 (8 calls). Beyond z = 38.5 the p-values are 0 in R, which
   also makes them tied (point 1): with z = 40, 41, 39.5 and 1.5, R prints 0.067 for u = 3 where the value is below
   1e-300. The page keeps logarithms throughout.
5. **Common effect: the bound is always stored in `u_R`.** The code tests `Umax$side == 'less '` (with a trailing
   space), so `u_L` is never filled: in all 15 "less" calls the bound for a decreased effect is returned as `u_R`, and for
   two-sided calls one number is given (the larger of the two; in 3 of 15 it belongs to the decreased direction). The page
   reports both directions under their own names.
6. **Method label.** metarep returns `repl.method = 'Pearson'` when t < 1 and `'Truncated-Pearson'` when t = 1 (the
   wrong way round, in all 1,269 calls). The page names the test that was used.

Kept as in R: the two-sided r-value is twice the smaller one-sided value (at most 1); with t < 1 the r-value is 1 when
fewer than u studies have a one-sided p-value at or below t; the bound is the last u before the first r-value above
alpha (alpha / 2 per direction for two-sided).

## Refusals

Fewer than two studies; a standard error that is not positive; u not a whole number from 1 to n; t outside (0, 1]; a
decimal comma in u or t; unreadable input lines. The common-effect version enumerates subsets and stops at 3,000,000
subsets for one u (the table and the bound then stop before that u, with a note; metarep has no limit and would run for
hours).

## Not covered

The forest-plot annotation of metarep; replicability for two trials (`twotrials`); p-values supplied without estimates.

## To re-run

    METAREP_SRC=/path/to/metarep/R ALMREP_PART=1 Rscript influence/validate/replicability-reference.R > part1.txt   # parts 1 to 3
    node influence/validate/replicability-reference-build.mjs part1.txt part2.txt part3.txt
    node --test hub/shared/tests/unit/b1-influence-replicability-r.test.mjs
    node --test influence/tests/replicability-output.test.mjs
