# Validation protocol: refined TSA page (`refined-tsa/`, engine `shared/refined-tsa.js`)

Pre-registered before any comparison of the page engine with R. The commit that adds this file is the
pre-registration. Later changes go under "Amendments" (A1, A2, ...) with the reason and the checks affected; the
text above that heading is not edited.

Written 4 Dec 2026. Before this file was committed, two reference-only calibration runs were made on
desktop-iljmsi3 (no page engine involved): `RTSA()` on the 12 corpus datasets under configuration A1 below (to see which
datasets RTSA refuses; laopaiboon2015 is refused with "less than 1% information"), and `ris(tau2 = 0)` (RTSA returns
minTrial 0 and a NaN total). No tolerance below was tuned on a comparison with the page.

## 1. References and versions
- RTSA 0.2.2 (CRAN; R source read from the installed package), R 4.6.0, on desktop-iljmsi3.
- metafor 5.2.1 (prediction intervals), metadat 1.6.0 (data), mvtnorm (version recorded by the oracle; Miwa algorithm).
- Independent exact reference: recursive numerical integration written in R inside `tests/oracle.R` (Jennison-Turnbull
  grid, mesh r = 96, Simpson rule, `uniroot` to 1e-14), separate from the page's JavaScript. It is checked against
  mvtnorm (Miwa, 4096 steps) on the first 6 looks of every efficacy-only probe.
- The oracle records every version in `tests/fixtures/oracle.json`; the comparison asserts RTSA 0.2.2.

## 2. Corpus (open data)
Twelve binary-outcome datasets from metadat 1.6.0 (GPL-2): dat.bcg, dat.egger2001, dat.li2007, dat.lee2004,
dat.nielweise2007, dat.lau1992, dat.anand1999, dat.laopaiboon2015, dat.hahn2001, dat.graves2010, dat.damico2009,
dat.hine1989. Ordered by publication year where the dataset has a year, else by row. Outcome: risk ratio.

Ten analysis configurations (RTSA `RTSA(type = "analysis")`, retrospective, no design object):
A1 mc 0.8, alpha 0.05, beta 0.1, two-sided, no futility, random_adj tau2, DL_HKSJ (RTSA defaults);
A2 as A1 with D2; A3 with I2; A4 fixed = TRUE; A5 re_method DL; A6 D2 with non-binding beta-spending futility (esOF);
A7 D2 with binding futility; A8 one-sided alpha 0.025 (D2); A9 mc 0.7, beta 0.2 (D2); A10 esPoc alpha spending (D2).
120 dataset-configurations.

Boundary probes: 26 design probes (`boundaries(type = "design")`: 2 to 20 looks, alpha 0.05/0.01/0.001, one- and
two-sided, O'Brien-Fleming and Pocock, none / non-binding / binding futility), 4 analysis probes
(`boundaries(type = "analysis")` with the design root), 12 `ris()` probes (prospective sizes with tau2, D2, I2; tau2 = 0;
tau2 chosen so the trial-count root is an integer or within 1e-7 or 1e-6 of one), one design-based analysis probe.

## 3. Quantities compared and tolerances
The page engine runs in Node.js (`require('shared/refined-tsa.js')`) with profile "rtsa" and the "per-side" spending
convention for every RTSA comparison.
- Integers (NF_full, NR_D2_full, NR_I2_full, NR_tau_full, the RIS used, minTrial, participants per trial, totals):
  exact.
- Meta-analysis quantities per look (tau2, I2, D2, fixed and random estimate on the log scale, z_fixed, z_random, naive
  CIs, information fraction): within 1e-9 x max(1, |reference|).
- Design root (inflation factor R): within 2e-4 of RTSA, 1e-6 of the exact reference.
- Efficacy boundaries (no futility, non-binding futility): within 2e-5 of RTSA, 1e-6 of the exact reference.
- Futility boundaries (non-binding): within 1e-3 of RTSA, 1e-5 of the exact reference.
- Binding futility designs: efficacy and futility boundaries within 1e-3 of RTSA, 1e-5 of the exact reference.
- TSA-adjusted CI (log scale): within 2e-5 x SE + 1e-9 of RTSA (the boundary tolerance carried through).
- Decisions at each look (efficacy crossed, futility crossed, continue): exact.
- Prediction intervals (not in RTSA): within 1e-8 of metafor (`rma(method = "DL", test = "knha")` + `predict` for the
  RTSA profile; `rma(method = "REML")` with mu +/- qt(.975, k-1) sqrt(tau2 + se^2) for the allmeta profile).
- RTSA errors: the page must refuse (throw a refusal) the same dataset-configuration; a refusal is one check.
- The mvtnorm cross-check of the exact reference: crossing probabilities within 1e-8 absolute of the target increments
  (reference self-check; involves no page).

## 4. Failure classes (assigned mechanically)
- **R limitation** only by one of these rules: (R1) an efficacy boundary at or after a look whose cumulative per-side
  alpha spent is at most 1e-8, where the page is within 1e-6 of the exact reference and RTSA is not within its
  tolerance (RTSA stops its search at 1e-9 absolute and sets the boundary to 20 below a 1e-9 spend); (R2) an integer
  from RTSA's `ceiling(uniroot(...))` where the exact root is within 1e-3 of an integer and the page equals the integer
  computed from the exact root; (R3) RTSA returns NaN, Inf or a negative participant count where the page's value is
  finite and solves the defining equation exactly.
- **Specification ambiguity** only for these pre-listed conventions: (S1) binding futility, two-sided designs
  (RTSA's efficacy recursion uses the upper continuation region only and stops its iteration at |tIe - alpha| < 1e-6;
  the page solves the binding equations on the full two-sided region to 1e-10); (S2) binding futility in analyses
  (RTSA makes a single pass, the page iterates to the fixed point); (S3) RTSA sets a futility boundary to 0 when a
  whole beta is spent at one look; (S4) a check that depends only on one of S1-S3 upstream (e.g. a decision or CI at a
  look whose boundary is S1). Any S-class failure must also show the page within tolerance of the exact reference
  where one exists.
- **App defect**: every other failure.

## 5. Planted defects (tests/planted-defects.test.cjs)
Each is applied to the engine source in memory and must lower the number of passing checks:
P1 the prediction interval uses the normal quantile instead of t(k-1); P2 the RIS formula drops the factor 2 for
two arms; P3 the per-side convention spends alpha in total (alpha/2 replaced by alpha / 2 of the total function);
P4 the D2-adjusted RIS uses I2; P5 the futility drift uses z(1 - alpha) for two-sided designs; P6 the binding
efficacy recursion ignores the futility region.

## 6. What counts as "beats R"
Only a claim with a test in `refined-tsa/tests/beats-r-*.test.cjs` that passes against the committed fixture:
an input where RTSA errors, returns NaN/negative/an inaccurate value and the page is correct against the exact
reference or a closed form; or a quantity RTSA does not report (the t(k-1) prediction interval) checked against
metafor. Where the page is not better, the README and PR say so.

## 7. Reporting
Pass counts as n_pass / n_checks with the denominator enumerated by kind (corpus checks, refusals, boundary-probe
checks, ris-probe checks, PI checks, reference self-checks), failures listed by class.

## Amendments
A1 (4 Dec 2026, before any comparison of the page with R). (a) The oracle also computes the exact reference for the
efficacy boundaries of every corpus analysis without binding futility (per-side spending at u / max(u), as RTSA's
analysis boundaries), and each such boundary is checked against it (tolerance 1e-6, as for the probes). Why: rule R1
requires the page to be within 1e-6 of the exact reference, and the original text gave an exact reference only for
the probes, so R1 could never apply to a corpus boundary. (b) Rule R1 also covers the TSA-adjusted CI at a look
whose boundary is covered by R1 (the CI is estimate +/- boundary x SE), on the same condition (the page's boundary
within 1e-6 of the exact reference). Checks affected: corpus boundaries and TSA-adjusted CIs at looks after a spend of
at most 1e-8; adds one "vs exact" check per corpus boundary.

A2 (4 Dec 2026, before any comparison of the page with R). The first full oracle run did not finish: an RTSA()
call on dat.anand1999 ran for more than 45 minutes and was stopped (the earlier configurations of that dataset had
completed; the configuration was not logged). Every RTSA call is now limited to 300 s elapsed and every exact-reference
design to 900 s; a call that hits the limit is recorded as "TIMEOUT". A timed-out RTSA dataset-configuration or probe
has no reference values, so it contributes no comparison check; it is listed by name in the report as not compared.
Checks affected: only those dataset-configurations or probes that time out.

A3 (4 Dec 2026, before any comparison of the page with R; made after reading the reference-only log of the A2 run).
(a) In that run RTSA stopped on 11 dataset-configurations with base-R messages ("missing value where TRUE/FALSE
needed", "non-numeric argument to binary operator"). Traced on dat.bcg: RTSA's Mantel-Haenszel risk-ratio variance
multiplies counts that metadat stores as integers, R's 32-bit integer arithmetic overflows to NA ("NAs produced by
integer overflow"), and the analysis stops. The corpus counts are therefore passed to RTSA as doubles, and the
integer-storage runs for dat.bcg (A1, A4) are kept separately (`int_runs`) as evidence for a beats-R test.
(b) RTSA errors are split mechanically: an error whose message is one of the messages in RTSA's own `stop()` calls
(listed in tests/compare.cjs from the 0.2.2 source) is an RTSA refusal, and the page (RTSA profile) must refuse the
same dataset-configuration (one check); any other error is an RTSA internal error, the dataset-configuration has no
reference values and contributes no check, and it is listed by name as not compared.
(c) The mvtnorm self-check uses pnorm for the first look (pmvnorm's Miwa algorithm rejects a 1 x 1 correlation
matrix). Checks affected: corpus references (all, via storage type; values change only where integers overflowed),
the RTSA-error rule, the first-look self-checks.

A4 (4 Dec 2026, POST HOC: made after the first comparison run had been seen). The REML prediction-interval reference
is metafor refitted with `control = list(threshold = 1e-13)` (`tests/oracle-pi.R`, `tests/fixtures/oracle-pi.json`).
Why: in the first run 168 of the 201 REML PI checks failed; on dat.bcg at k = 3 the page's tau^2 was 0.0872068 and
metafor's 0.0872012. metafor's default REML stopping rule (threshold 1e-5 on the change in tau^2) leaves tau^2 errors
of that size, larger than the pre-registered 1e-8 PI tolerance. oracle-pi.json also records the REML score at both
fits so the more accurate one can be seen. Checks affected: the REML PI checks only. The DL + HKSJ PI reference
(closed form, no iteration) is unchanged. The first-run counts are reported alongside the final ones.

A5 (4 Dec 2026, POST HOC: comparison-code corrections after the first and second runs were seen). (a) The last
boundary of an RTSA analysis sits at the design root R (RTSA appends it); its information fraction is the root, so it
is compared with the root tolerance (2e-4), not 1e-9. (b) The corpus "vs exact" check recomputes the page's
boundaries at RTSA's information fractions (RTSA's root), because the exact reference was computed there; comparing
the page's boundary at its own root (which differs from RTSA's by up to about 1e-6, within the root tolerance) with
the reference at RTSA's root confounded the two and, at boundaries near z = 15-20, produced differences of up to
1e-5. (c) A1(b) applies R1 to "the TSA-adjusted CI"; the code had applied it to the fixed-effect CI only, and now
applies it to the random-effects CI as well. Checks affected: final-look information fractions; corpus "vs exact"
checks and the R1 rule that depends on them; random-effects TSA-adjusted CIs at looks covered by R1.
Engine changes made after the comparison runs (these are corrections of the page, not of the protocol): the RTSA
profile now reproduces RTSA's handling of the order column (see beats-r-order.test.cjs), and the integration mesh was
raised from r = 48 to r = 96 (r = 48 left z errors up to 3e-6 at looks spending below 1e-20).

A6 (4 Dec 2026, POST HOC: after the third full run, 14,200 of 16,060 checks, 78 classed app defect). (a) Rule R1 is
narrowed for TSA-adjusted CIs: it now applies only when the boundary at that look itself failed against RTSA (as
written, A1(b) also excused a CI at any later look, which could hide a CI difference with another cause; it did:
see the engine changes below). (b) Rule R1 is extended to the decision check when the two decisions differ and a
boundary at or before the later of the two decision looks failed against RTSA and is itself classed R1 (in the third
run RTSA's boundary was 20 where the exact boundary is about 10.8, so the page stopped for efficacy at an earlier
look than RTSA). (c) The final boundary's information-fraction check in binding-futility analyses is S4 (it is the
root, which is S1). Checks affected: TSA-adjusted CIs at looks after a tiny spend; decisions; one timing check.
Engine changes after the third run (corrections of the page's RTSA profile, found by the comparison): (i) RTSA applies
its final boundary (at R) to the first trial whose information reaches R; the page had left that trial without a
boundary. (ii) RTSA's fixed-effect TSA-adjusted CI uses the inverse-variance SE whenever tau^2 > 0 at the look
(its stored fixed-effect variance is overwritten by the inverse-variance one), not the Mantel-Haenszel SE of the
estimate it is centred on; the RTSA profile now reproduces this, the allmeta profile keeps the Mantel-Haenszel SE.
