# nma-dose-response-app: validation against MBNMAdose and independent R

Run 23 Dec 2026. R 4.6.0, MBNMAdose 0.5.1, rjags 5.6 / JAGS 5.0.3. MBNMAdose was archived from CRAN on 12 Dec 2026
("issues not corrected in time"); it was installed from the CRAN archive tarball
(`src/contrib/Archive/MBNMAdose/MBNMAdose_0.5.1.tar.gz`), with its dependency `overlapping` built from CRAN source.

Files (all under `tests/`): `mbnmadose-datasets.R` (the page's 13-row example + two seeded simulated networks),
`mbnmadose-indep.R` (independent base-R fits), `mbnmadose-r-validation.R` (MBNMAdose + independent R, writes
`fixtures/mbnmadose-<dataset>-<part>.json`), `mbnmadose-page-specs.cjs` (records the FP powers the page's own AICc
search selects), `mbnmadose-page-run.cjs` / `mbnmadose-compare.cjs` (run the page's own engine through `p61_page.cjs`),
`mbnmadose-r-validation.test.cjs` (`node --test`), `mbnmadose-report.cjs` -> `fixtures/mbnmadose-comparison-report.txt`.
Reproduce from the repo root: `node tests/mbnmadose-page-specs.cjs`, then `Rscript tests/mbnmadose-r-validation.R <sample13|sim1|sim2> <loglinear|fp|emax> 5000`.

Quantity compared: fixed-effect dose-response curve contrast versus placebo at every observed dose of every agent
(study baselines free, arms independent, f(placebo, dose 0) = 0 in R). The log and FP terms use the page's documented dose
shift (half the smallest positive dose of the agent), applied identically in R.

## Result
| Page feature | R reference | Result |
|---|---|---|
| Log-linear (fixed effect) | independent base-R joint WLS (lm) | agree to 8e-16 (tolerance 1e-8), 3 data sets |
| Log-linear | MBNMAdose `dfpoly(degree=1, power.1=0)` | agree within Monte-Carlo error: max 0.018 / 0.033 / 0.020 posterior SD, max 1.0 / 2.0 / 1.2 MCSE (tolerance 4 MCSE) |
| Fractional polynomial, powers as the page selected them | independent base-R, same model (Placebo given its own constant term as the page does) | agree to 3e-15 relative (tolerance 1e-8) |
| Same | MBNMAdose `dfpoly`, only where all agents share one power (13-row example, power 1) | **DISAGREE** by up to 0.047 (0.90 posterior SD). Cause traced, not tuned: the page treats Placebo as an agent with its own FP constant, so its active-agent curves do not satisfy f(0)=0 relative to placebo; MBNMAdose and independent R with f(0)=0 agree with each other (1.05 MCSE) |
| FP power / degree selection by AICc | none | **no R reference** (the page's own algorithm). The two simulated networks make the page choose agent-specific powers, which MBNMAdose cannot fit, so no MBNMAdose comparison exists there |
| Emax (fixed effect) | independent base-R, joint profile-SSE optimum (60 starts) | **DISAGREE**: page curve contrasts differ by up to 0.179 / 0.089 / 0.073; on the same objective the page's parameters give SSE 1.554 / 31.19 / 32.44 against the R optimum 0.0750 / 29.64 / 30.86 (the R objective reproduces its own optimum to 1e-12 when evaluated in node). The page stops short of the joint optimum |
| Emax | MBNMAdose `demax(emax="rel", ed50="rel")`, default priors | not a usable oracle: ED50 is weakly identified, posterior means differ from the maximum-likelihood fit, and the sampler is poor on the simulated sets (min ESS 679 / 139 / 281; Rhat up to 1.17 on ED50/Emax of one agent in sim1). Page vs posterior mean up to 2.2 / 1.5 / 3.6 posterior SD. Recorded, not asserted |
| Hill, restricted cubic spline, AICc auto-selection, random-effects tau2, covariates, the other 40+ methods | none | **no R reference** (not fitted by MBNMAdose; not compared) |

The existing `parity-*` oracles (dosresmeta::fracpol basis, network distance, grid, metadata) are untouched and cover
only those utilities, not the dose-response model fit.
No source change was made to the page; the Emax and FP findings are reported, not fixed.
