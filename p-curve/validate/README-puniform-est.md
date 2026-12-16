# p-uniform, all six estimators: check against R

The panel "p-uniform: all six estimators" on the p-curve page (`p-curve/puniform-est.js`, `puniform-est-ui.js`) is
the page's version of `puniform::puniform(yi =, vi =, side =, method =)` of the R package **puniform** 0.2.8
(van Aert) for the methods `"P"`, `"LNP"`, `"LN1MINP"`, `"KS"`, `"AD"` and `"ML"`. The page already had method P
for p-values typed into the p-curve box (z statistics with variance 1); this panel takes effect sizes with their
variances, both directions, and computes all six methods at once.

p-uniform uses the studies that are statistically significant in one direction (one-sided p below alpha / 2). For an
effect d the conditional p-value of study i is q_i(d) = P(Z > (y_i − d)/s_i) / P(Z > z_cv − d/s_i), uniform when d
is the true effect. The estimate is the d that makes the q_i look uniform:

| method | estimate | interval | tests |
|---|---|---|---|
| P | Σq = k/2 | Σq at the 2.5% points of the Irwin-Hall distribution | Σq at d = 0 (no effect) and at the fixed-effect estimate (publication bias) |
| LNP | Σ −log q = k | gamma(k) quantiles | the same sums, gamma(k) |
| LN1MINP | Σ −log(1 − q) = k | gamma(k) quantiles | the same sums, gamma(k) |
| KS | smallest Kolmogorov-Smirnov distance | none | none |
| AD | smallest Anderson-Darling statistic | none | none |
| ML | maximum of the truncated-normal likelihood | likelihood ratio | likelihood ratio |

## What was compared

`puniform-est-reference.R` runs, on 28 data sets (45 combinations of data, direction and significance level):

- `puniform()` as shipped, 270 calls (6 methods);
- an independent solution to machine precision written in that script, for the 34 combinations with at least one
  significant study: conditional p-values from `pnorm(log.p = TRUE)` (far in the tail from the asymptotic series of
  the Mills ratio), bisection down to neighbouring doubles, the Kolmogorov-Smirnov minimum as the crossing of D+ and
  D−, the Anderson-Darling minimum from a scan of 4,000 points and `optimize()`. It shares no code with the
  package or with the page.

Data: McCall and Carriger 1993 (the package's own example), nine sets of metadat (BCG, Lehmann 2018,
Bangert-Drowns 2004, Molloy 2014, Hackshaw 1998, Egger 2001, Baskerville 2012, Normand 1999, Konstantopoulos 2011),
and constructed sets: one base set of z values in standardised units, in mmHg (× 40) and in tiny units (× 0.001);
one and two studies; studies 0.001 to 0.035 and 1e-6 above the critical value; z from 6 to 14 and from 25 to 45;
one precise study among small ones; identical studies; simulated sets with selection of 40 to 900 studies. The run
takes about four minutes in webR (R 4.5.1), in four parts (`PUNIEST_PART`).

| | cases | page against R |
|---|---|---|
| estimates and interval limits of P, LNP, LN1MINP, ML; KS estimate — against the exact solution | 34 | 1.8e-10 of max(largest standard error, value); 1e-11 or better outside the set that sits 1e-6 above the critical value |
| test statistics and p-values (LNP, LN1MINP), KS distance, AD statistic, likelihood-ratio statistics — exact solution | 34 | 3.3e-10 |
| Anderson-Darling estimate (a minimum is located to the square root of the rounding error) | 34 | 4e-8; the page's minimum is never above R's |
| fixed-effect line and Q | 34 | 2e-15 |
| Irwin-Hall critical values, k = 1 to 100, against the package's table | 100 | 5e-8 (the table has 7 decimals) |
| `puniform()` as shipped, standardised data: estimates of P, LNP, LN1MINP, KS, ML | 173 calls | within 1.4e-4 (its searches stop at 1e-4) |
| the same, interval limits | | within 4.1e-3 |
| `puniform()`, test statistics and p-values of LNP and LN1MINP, fixed-effect line | 58 calls | 8e-9 |
| no significant study: R stops, the page refuses | 11 | same cases |

Tests: `hub/shared/tests/unit/pcurve-puniform-est-r.test.mjs` (17) and
`hub/shared/tests/p-curve-puniform-est.spec.mjs` (11 browser tests).

## Where puniform 0.2.8 is weak, and what the page does

1. **The answers depend on the unit of the effect sizes.** `bisect()` stops when the interval is shorter than 1e-4
   *or the statistic is within 1e-4 of its target*, both in absolute terms. On a standardised scale that costs the
   fourth decimal of an estimate and up to 0.004 of an interval limit (LN1MINP, upper limit, Bangert-Drowns 2004,
   left side). In other units it is worse: the base set gives P = 0.2752 in standardised units and, with the same
   data in units 1,000 times smaller, 0.000215 for P, LNP and LN1MINP alike (true values 0.000275, 0.000271,
   0.000269), KS = 1.50 (true 0.00030), ML = 0.250 (true 0.00034) and no AD estimate. In mmHg (× 40) ML gives 3.25
   with a lower limit of 0.31 and no upper limit, where the answer is 13.59 (6.63 to 19.34): the likelihood is only
   searched on a grid from −15 to 3. The page solves every equation down to neighbouring doubles and gives the
   same answer in any unit.
2. **Anderson-Darling: one local search from d = 0.** The statistic can have several local minima (the conditional
   p-value of a precise study runs from 0 to 1 over a short stretch of d). `nlm()` started at 0 stops away from the
   smallest value in three of the ordinary sets here: McCall and Carriger at alpha = 0.10 (0.289, statistic 1.244; smallest
   at 0.342, statistic 1.235), Hackshaw 1998 (0.129 for 0.169), one precise study among small ones (0.122,
   statistic 0.419; smallest at 0.134, statistic 0.199). With z values of 25 to 45 it returns its starting value 0.
   The page scans the whole range (an even grid plus the points where each study's own q passes a set of levels),
   refines every local minimum and reports how many there are.
3. **Kolmogorov-Smirnov: a numerical minimiser on a function with corners**, searched within 1.5 of the P
   estimate. With z of 25 to 45 it returns 0.760 where the smallest distance is at 0.550. D+ = sup(F_n − q) falls
   with d and D− = sup(q − F_n) rises, so the smallest distance is exactly where they cross; the page finds that
   crossing.
4. **Maximum likelihood fails with many studies.** `ml()` takes `log(prod(q))`; with 703 significant studies the
   product underflows, every grid value is −Inf and the call stops with "argument is of length zero". With 396
   studies the estimate comes out but the test of no effect is reported as L = Inf, p = 0. The page sums logs.
5. **Studies on the critical value.** When the significant studies are only just significant the estimate is far
   below the data. The package switches to an approximation formula and wider search limits and reports NA beyond
   them: with three studies 1e-6 above the critical value, ML is NA and AD is −7,377 (smallest statistic at
   −62,278); with studies 0.001 to 0.035 above it, the P estimate is −12.9467 where the equation is solved by
   −12.9476. The page computes the normal tail in logs with a continued fraction, needs no approximation and no
   limits, and adds a note that such estimates carry almost no information.
6. **Method P: normal approximation for the p-values, table for the critical value.** The interval uses a table of
   Irwin-Hall critical values to 7 decimals up to 100 studies (the page's exact values confirm every entry) and the
   normal approximation beyond; both tests use the normal approximation for any k. With one study the exact p of
   the test of no effect is q itself; for McCall and Carriger (11 studies) puniform prints 0.1187 and 0.0045, the
   exact values are 0.1205 and 0.0038. The page computes the Irwin-Hall distribution exactly (rational arithmetic)
   up to 300 studies, shows the exact p-values and prints puniform's beside them.

Not a fault, a small loss: for q near 1e-48 the package forms `log(1 - q)` directly and its LN1MINP statistic is
8e-9 off (relative).

## What the page refuses or flags

No studies; a variance that is not positive; a level outside (0, 1); no study significant in the stated direction
(R: "No significant studies on the specified side"). Notes are shown for one significant study, for estimates far
from the data, for several local minima of the Anderson-Darling statistic, and for more than 300 significant
studies (normal approximation for method P).

## Not covered

Effect sizes computed inside `puniform()` from means, t values or raw correlations (the page takes effects and
variances; the effect-size converter page computes them), the plot of the transformed p-values (`plot = TRUE`;
the conditional p-values are in the table and the CSV), critical values from the t distribution of each study
(puniform uses them for its own effect-size input, not for `yi`/`vi`). p-uniform* and the hybrid method are
separate panels (pull requests #1122, #1123, #1126).
