# netimpact() fault count and POTH on the nma page

## 1. How often is netmeta::netimpact() wrong? (netmeta 3.4-0, WebR, corpus `nma/validate/corpus`)

Oracle: exact leave-one-study-out refit with study dropped (not down-weighted). Raw output: `netimpact-runs/`.

| network | studies | common-effect values wrong (>1e-6) | random values wrong | note |
|---|---|---|---|---|
| dietaryfat | 10 | 28 of 30 (max diff 0.79) | 28 of 30 (0.74) | reproduced live; documented earlier in `nma-inconsistency/validate/README-netimpact.md` |
| smokingcessation | 24 | 144 of 144 (max diff 0.84) | 0 of 144 | |
| Woods2010 | | 0 of 18 | 0 of 18 | |
| Franchini2012 | | 0 of 70 | 0 of 70 | |
| parkinson | | 0 of 70 | 0 of 70 | |
| Gurusamy2011 | | 0 of 165 | 0 of 165 | |
| Stowe2010 | | 0 of 174 | 0 of 174 | max diff 7e-15 |
| Senn2013 | 26 | 0 of 1170 | 0 of 1170 | max diff 3e-14, 375 s |
| Dogliotti2014 | 19 | **netimpact() stops with an error** | same | "system is computationally singular (rcond 2.6e-18)" |

Dogliotti2014: refitting with each study's SE set to 1000 x the largest SE (what netimpact does) is singular
for AFASAK-I, SPAF-I and EAFT, the studies with the smallest standard errors; the other 16 refit fine. So
netimpact() cannot be run on that network at all; the page's port returns values (19 studies).
I did not check the page's Dogliotti values against an independent oracle.

**Not completed:** Baker2009 (38 studies) and Linde2015 (59) were too slow in WebR; Linde2016 (93) was not tried;
Dong2013 is refused by netmeta (incomplete multi-arm sets). So the count is 9 of 13 corpus networks examined:
**2 give wrong numbers (common-effect), 1 errors, 6 are exact.** The fault tracks very small SE ratios
(dietaryfat 0.072, smokingcessation 0.094, Dogliotti 0.108) but ratio alone does not predict it
(Woods .445 ok; Baker .044 and Dong .046 untested).

## 2. POTH on the nma page

POTH (Wigle et al., arXiv 2501.11596) was already on main as `shared/poth.js` and a standalone `poth/` page.
This branch adds, to the nma page ranking, a panel with: POTH, a SUCRA-based POTH from the page's existing
10,000-draw simulation (independent cross-check), a "do not call any treatment best" warning when POTH < 0.5,
a top-versus-second-ranked p-value, leave-one-treatment-out POTH (rPOTH) and cumulative POTH over the ranking
(code `shared/poth-subsets.js`).

- Reference: `poth-reference.R/json`. The CRAN `poth` package is not in the WebR bundle and netmeta 3.4-0 has no
  `poth()`, so the R side is the paper's equations written in R on netmeta fits (R 4.5.1, netmeta 3.4-0).
  P-scores agree with `netrank` to 1.1e-16; 704 checks at 1e-12 in `hub/shared/tests/unit/poth-subsets.test.mjs`.
  This is not a comparison with the authors' package.
- Benchmark (`poth-corpus.json`, 12 networks): POTH < 0.5 in 3 (Gurusamy2011 0.388, Woods2010 0.488,
  dietaryfat 0.032); median 0.704; Spearman with share of significant pairs 0.87.
  In all 12 networks the P-score-best treatment is not distinguishable from the second-best at 5% (p 0.08 to 0.87);
  e.g. Dogliotti2014 has POTH 0.906 yet best vs second p = 0.41. POTH alone can therefore look reassuring, which is
  why the top-two line is shown.
