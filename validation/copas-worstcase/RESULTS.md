# Worst-case publication bias for M unpublished studies: page against metasens::orbbound()

**Question.** M studies are unpublished and M is known. How often is the true bias larger than the stated worst case?

**Compared.** `metasens::orbbound()` 1.5-3 (Copas-Jackson 2004 bound, tau^2 estimated from the published studies) and the
page's two bounds from the same studies and the same REML tau^2:

- *any selection*: drops the Copas-Jackson assumption that publication depends on the standard error only;
- *corrected*: also allows for the published studies looking less heterogeneous than all studies, because they are selected.

Design and verdict rule were fixed first (`PROTOCOL.md`): eight selection scenarios of Hu et al. 2025 (arXiv:2508.17716), 25
studies, mean publication probability 0.9, 0.7, 0.5 or 0.3; 500 data sets per cell (16,000; 198 had fewer than 3 published
studies and are left out). The bias is |estimate from published - estimate from all 25|.

## Result (`results.json`)

| Data sets where the true bias exceeds the bound, % (MCSE) | orbbound | any selection | corrected |
|---|---|---|---|
| All 15,802 | 22.5 (0.33) | 20.5 (0.32) | 5.2 (0.18) |
| Copas-Heckman selection, 7,937 | 1.2 (0.12) | 1.1 (0.11) | 0.2 (0.05) |
| Selection on y/se, 7,865 | 44.0 (0.56) | 40.1 (0.55) | 10.3 (0.34) |
| Median width relative to orbbound | 1 | 1.03 | 1.66 |
| True mean inside estimate -+ (bound + 1.96 SE), % | 95.5 (0.16) | 95.8 (0.16) | 98.9 (0.08) |

The Node simulation uses the page's port of orbbound(). On 319 data sets generated and analysed in R 4.6.0 (10 per cell, 1 left
out) the port equals metasens 1.5-3 to a relative 6e-15, and the rates agree (24.8, 21.3, 5.3%; `metasens-subset.json`).

**Verdict: beats orbbound() on the pre-set rule, by being wider.** The corrected bound fails about a quarter as often and in
neither group more often, but it is 1.66 times as wide.

## Limits

- **The gain is the width, not the shape.** After the results were known we multiplied orbbound() by the constant 1.64 (the median
  ratio in the R subset): it was exceeded in 4.1% of 318 data sets, the corrected bound in 5.3% (`widened.json`). The method's
  contribution is a derivation of how much wider the bound must be; no advantage over a well-chosen constant was shown.
- Dropping the Copas-Jackson assumption alone changes little (22.5% to 20.5%).
- The corrected bound is not a guarantee: exceeded in 34% of data sets in the worst cell (P1, publication probability 0.9).
- For Copas-Heckman selection orbbound() already holds, so there the corrected bound is needlessly wide.
- The derivation is the project's own and has not been peer reviewed. It uses normal effects, M known, and one set of scenarios.
- The bound of Hu et al. was not run: the arXiv page links no code and a web search found none.

## Reproduce

On 2026-12-23 CRAN also had metasens 1.5-3.

`node simulate.cjs 500 > results.json`; `Rscript sim.R <folder> 10` then `node analyse.cjs <folder>` and `node widened.cjs <folder>`.

## Wording for the paper

In 15,802 simulated meta-analyses with a known number of unpublished studies, the true publication bias exceeded the
Copas-Jackson worst-case bound (metasens 1.5-3) in 22.5% (MCSE 0.33) and our corrected bound in 5.2% (0.18). The corrected bound
was 1.66 times as wide at the median, and the improvement is attributable to that width. The failures of the original bound were
concentrated in selection on the test statistic (44.0% against 1.2% under Copas-Heckman selection).
