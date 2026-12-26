# B9 beyond-R: calibrated Benford screen (`shared/benford-extra.js`)

Reproduce: `node validation/b9-benford-extra/simulate.cjs` (about 35 s, seed 20261222, writes `results.json`);
`node --test tests/b9_benford_extra.test.cjs` (17 tests).
**R (`BenfordTests`, `benford.analysis`) was not run.** Correctness is pinned by hand enumeration and an independent
brute-force oracle (all k^n sequences), not by an R comparison. Everything below is simulation, not a field study.

## What was added
| | |
|---|---|
| (a) gate | range of magnitude `log10(max/min) >= 3` and `n >= 100`; otherwise a stated warning. First- and second-digit tests are marked "not interpretable" when the range fails. |
| (b) p-values | exact multinomial enumeration when `C(n+k-1,k-1) <= 3e6` (n <= 19 at k = 9: C(27,8) = 2,220,075 tables; n = 20 gives 3,108,105 and falls to Monte Carlo; corrected after the pc2 comparison), seeded Monte Carlo `(1+#{sim>=obs})/(B+1)` up to n = 300, asymptotic chi-square above that. Statistic: Pearson chi-square (MAD also supported). |
| (c) screens | first digit (Benford), second digit (Benford, `P2(d)=sum_k log10(1+1/(10k+d))`), last digit (uniform). Holm adjustment across the interpretable tests. Decimals lose trailing zeros on parsing, so for non-integer data the last-digit test is on the last non-zero digit (uniform 1-9). |
| (d) calibration | at the user's n: the share pi of leading digits replaced by uniform ones that the chi-square test detects with 80% power (alpha divided by the family size on the page). |

## 1. Is the asymptotic chi-square off at small n? Only mildly. (honest negative on the premise)
Exact size of the nominal 5% asymptotic test (full enumeration of all tables, Benford null, k = 9):

| n | 8 | 10 | 12 | 15 | 20 |
|---|---|---|---|---|---|
| true size | 0.0553 | 0.0574 | 0.0556 | 0.0532 | 0.0527 |

Simulated type I (R = 20000, direct multinomial draws), nominal 0.05:

| n | 20 | 30 | 50 | 100 | 200 | 500 | 1000 | 2000 |
|---|---|---|---|---|---|---|---|---|
| asymptotic chi-square | 0.054 | 0.052 | 0.054 | 0.051 | 0.051 | 0.050 | 0.052 | 0.051 |
| Monte-Carlo (B = 199; R = 2000/800) | 0.040 | 0.043 | 0.055 | 0.035 | 0.044 | n/a | n/a | n/a |
| exact test (enumerated) | <= 0.05 by construction (n <= 20) | | | | | | | |

So the asymptotic p is liberal by at most about 0.5-0.7 percentage points at n = 8-20 and fine from n = 30. The exact/MC p
is valid but conservative (0.035-0.055 observed; MC error at R = 800 is about +/-0.015). The real small-n problem is **power**, not size (section 3).
Second-digit and last-digit asymptotic type I are also near 0.05 (0.042-0.053 at n = 30, 100, 500).

### The decisive finding: the fixed Nigrini MAD >= 0.015 rule
The page's existing flag is `MAD >= 0.015 or chi-square p < 0.05` (verdict text applies it for n >= 30). Under a true Benford null:

| n | 20 | 30 | 50 | 100 | 200 | 500 | 1000 | 2000 |
|---|---|---|---|---|---|---|---|---|
| MAD >= 0.015 flagged | 0.999 | 0.999 | 0.989 | 0.917 | 0.607 | 0.069 | 0.001 | 0 |
| page rule (MAD or chi p) | 0.999 | 0.999 | 0.989 | 0.917 | 0.607 | 0.085 | 0.052 | 0.051 |

The existing page therefore reports "DEVIATES from Benford" for about 92% of perfectly Benford samples at n = 100 and 61% at n = 200. The MAD
cut-off was designed for large samples. `benford-v1.js` is **not changed** in this PR (out of scope, existing tests pin it); the new panel
shows the calibrated p beside it. Recommend a follow-up that drops the MAD term from the red/green verdict for n < ~1000.

## 2. Calibration statement: accuracy (alternative = share pi of leading digits replaced by uniform digits)
`piMin` = minimum detectable pi at 80% power, alpha 0.05, df = 8. "Sim power" is the simulated power at `piMin` (pi capped at 1 when `piMin > 1`).

| n | 20 | 30 | 50 | 100 | 200 | 500 | 1000 | 2000 |
|---|---|---|---|---|---|---|---|---|
| piMin | 1.37 | 1.12 | 0.87 | 0.61 | 0.43 | 0.27 | 0.19 | 0.14 |
| MAD at piMin | 0.082 | 0.067 | 0.052 | 0.037 | 0.026 | 0.016 | 0.012 | 0.008 |
| detectable at 80%? | no | no | yes | yes | yes | yes | yes | yes |
| sim power, asymptotic test | 0.59 | 0.76 | 0.85 | 0.83 | 0.83 | 0.80 | 0.82 | 0.81 |
| sim power, MC-exact critical value | 0.60 | 0.76 | 0.84 | 0.83 | 0.82 | 0.82 | 0.83 | 0.80 |

The closed-form calibration matches simulated power to within about 0.05 at every n (it slightly understates power at n = 50-200), including the
"not detectable" cases at n <= 30: even if every leading digit were invented uniformly, power at n = 20 is about 0.6. A clean first-digit
result at n < 40 carries almost no information. Practical numbers: at n = 100 about 61% of digits must be invented to be seen reliably; at n = 500 about 27%.

## 3. Power against planted fabrication (data-level, through `screen()`; Holm over interpretable tests, alpha 0.05)
Genuine data: `round(10^(1+4U))` (four whole decades; a fractional-decade log-uniform is itself non-Benford, an error caught while building this).
Fabrications: **rounded to 5** = genuine rounded to a multiple of 5; **invented uniform digits** = first digit and all later digits uniform, 1-4 digits;
**human-like bias** = first digit from a 50/50 Benford-uniform mixture, later digits uniform, last digit 0 (20%) or 5 (20%) else uniform. Rejection rates:

| n | scenario | first (asym) | first (exact/MC) | second | last | **Holm family** |
|---|---|---|---|---|---|---|
| 30 | genuine (type I) | 0.033 | 0.030 | 0.043 | 0.040 | 0.050 |
| 30 | rounded to 5 | 0.058 | 0.050 | 0.373 | 1.00 | 1.00 |
| 30 | invented uniform | 0.79 | 0.76 | 0.075 | 0.055 | 0.64 |
| 30 | human-like | 0.25 | 0.23 | 0.09 | 0.69 | 0.62 |
| 100 | genuine (type I) | 0.050 | 0.043 | 0.045 | 0.065 | 0.053 |
| 100 | rounded to 5 | 0.055 | 0.050 | 0.89 | 1.00 | 1.00 |
| 100 | invented uniform | 1.00 | 1.00 | 0.07 | 0.058 | 0.995 |
| 100 | human-like | 0.67 | 0.66 | 0.16 | 1.00 | 0.995 |
| 300 | genuine (type I) | 0.084 | 0.072 | 0.052 | 0.040 | 0.052 |
| 300 | rounded to 5 | 0.044 | 0.044 | 1.00 | 1.00 | 1.00 |
| 300 | invented uniform | 1.00 | 1.00 | 0.16 | 0.048 | 1.00 |
| 300 | human-like | 0.99 | 0.99 | 0.60 | 1.00 | 1.00 |

R = 400 (n = 30, 100) or 250 (n = 300), so rates carry about +/-0.02-0.03. Reading it honestly:
- **The first-digit test cannot see rounding to 5** (about 5% at every n). Rounding is caught by the last-digit test, and by the second-digit test from n about 100.
- **The last-digit test cannot see invented uniform digits** (about 5%). Each screen has a blind spot; the family covers both. Holm costs a little power for the first-digit test (n = 30 invented: 0.79 alone, 0.64 in the family).
- At n = 30 a single-test first-digit screen finds only about 25% of human-like bias. Power is low until n is in the hundreds, as the calibration statement says.
- Exact/MC p is slightly less powerful than the liberal asymptotic p (for example 0.76 vs 0.79 at n = 30), the price of a valid size.
- Genuine data at n = 300 shows first-digit asymptotic rate 0.084 on R = 250 (binomial SE about 0.014, so about 2.5 SE high; possibly chance among the ~36 cells in this table, not investigated further; the family rate, 0.052, is on target). The Holm family false-positive rate on genuine wide-range data was 0.043 (n = 100, R = 400) and 0.023 (n = 300, R = 400), within the nominal 0.05.

## 4. Why the gate matters: false alarms on naturally non-Benford data
Rates of flagging, genuine non-fabricated data. "ungated page rule" = `MAD >= 0.015 or chi-square p < 0.05` as on the current page; "chi p < .05" = ungated chi-square alone;
"gated Holm" = the new screen's family flag, which skips first/second digit when range < 3 orders. R = 300 (n = 50, 100) or 150 (n = 500).

| data | n | ungated page rule | chi p < .05 | gate range OK | gated Holm flag |
|---|---|---|---|---|---|
| \|SMD\| ~ N(0.3, 0.25), 2 dp | 50 | 0.997 | 0.38 | 0 | 0 |
| | 100 | 1.00 | 0.79 | 0 | 0 |
| | 500 | 1.00 | 1.00 | 0 | 0 |
| odds ratio, lognormal(0.2, 0.3), 2 dp | 50 | 1.00 | 1.00 | 0 | 0.047 |
| | 100 | 1.00 | 1.00 | 0 | 0.017 |
| | 500 | 1.00 | 1.00 | 0 | 0.06 |
| percentages 20-80 | 50 / 100 / 500 | 1.00 | 1.00 | 0 | 0 |
| sample size, 2 decades (20-2000), genuine Benford | 100 | 0.91 | 0.047 | 0 | 0.037 |
| sample size, 4 decades (10-1e5), genuine Benford | 100 | 0.89 | 0.043 | 1 | 0.057 |
| | 500 | 0.10 | 0.053 | 1 | 0.067 |

- Without the gate, bounded/narrow-range effect sizes are flagged essentially always once n >= 100 (SMD 79%, OR and percentages 100%); with the gate the first- and second-digit tests are withheld, and the only remaining test (last digit) flags at about the nominal rate (<= 0.067).
- **Gate cost, an honest negative:** the 2-decade sample-size data are genuinely Benford (chi p < .05 rate 0.047) but the gate (>= 3 orders) refuses to interpret them. The gate is conservative by design; a 2-decade quantity needs the user's judgement, and the panel says so rather than claiming a verdict.
- The gate uses the full range `max/min`, so a single stray value can make narrow data pass (and one zero or typo can do the same). A robust range (for example 5th-95th percentile) was not evaluated; flagged as a limitation.
- Last-digit screen on 2-dp effect sizes: values such as 0.34 have 2 significant digits and are excluded (`minSig = 3`), so for typical SMD/OR data the last-digit test has few or no usable values. It is a screen for counts and totals with >= 3 digits.

## Limitations
- Simulated data only; no real fabricated or retracted datasets were screened. The fabrication models are my own and a motivated fabricator could avoid them.
- A flag is a prompt to look, never proof. Last-digit non-uniformity is also produced by legitimate rounding conventions; second-digit and first-digit deviations by non-Benford quantities that nonetheless span 3+ decades (for example administratively set sizes).
- Monte-Carlo p-values on the page use B = 4000, seed fixed (20261221), so they are reproducible but have Monte-Carlo error of about 0.003 near p = 0.05.
- Calibration assumes one alternative (mixture toward uniform digits) and the chi-square statistic; other fabrication styles have different power. Alpha for the first-digit calibration is divided by the family size on the page (Bonferroni, conservative against Holm).
- Page tests: `benford-screen/tests/test_benford.py` could not be run here (scipy is not installable in this sandbox); `test_structure.py` and the new `test_extra_smoke.py` pass. `benford-v1.js` is unchanged. At 390 px the page has no horizontal overflow with the new panel (checked in headless Chrome via CDP, both example loads); at 320 px the page already overflowed by 9 px before this change (grid `minmax(280px,...)`), unchanged.

## Suggested paper wording
"We screened leading-digit, second-digit and terminal-digit distributions using exact multinomial or seeded Monte-Carlo goodness-of-fit p-values (Pearson chi-square), with Holm adjustment across tests. A Benford-based test was interpreted only when the values spanned at least three orders of magnitude, and n >= 100 was required for confident interpretation. In simulation (seeded, 20 000 replicates), the asymptotic chi-square was close to nominal size from n = 30 (0.052) and slightly liberal below (0.053-0.057 at n = 8-20), whereas the fixed Nigrini MAD >= 0.015 rule flagged 92% of Benford-conforming samples at n = 100. At n = 100 the screen reliably detects (80% power) a first-digit distribution in which about 61% of leading digits are replaced by uniform ones; it detected rounding to multiples of 5 only through the terminal-digit and second-digit tests. Results are indicators for further review, not evidence of misconduct."

## pc2 R comparison (2026-12-23): BenfordTests, benford.analysis and base R
Environment: R 4.6.0, BenfordTests 1.2.0, benford.analysis 0.1.5. This supersedes the "R was not run" statement at the top. Scripts: `r-compare-dump.cjs` (90 seeded datasets, 5 generators x 9 sample sizes x 2 replicates, n = 8 to 1000; writes the page's digit counts and p-values; also runs the 20,000-replicate n = 300 check; about 19 min) and `r-compare.R` (R side). Reproduce: `node r-compare-dump.cjs cases.json`, then `Rscript r-compare.R cases.json`.

| Comparison | Cases | Result |
|---|---|---|
| First-digit counts, page vs R (`BenfordTests::signifd`) | 90 | identical in 90/90 |
| First-digit asymptotic chi-square p, page vs `BenfordTests::chisq.benftest(digits = 1)`, `benford.analysis::benford()$stats$chisq` and `chisq.test` | 90 | max absolute difference 6.3e-14 (every case far inside 1e-6) |
| Second-digit counts (independent R digit extraction) and p vs `chisq.test` with `benford.analysis::p.this.digit.at.n` probabilities | 90 | counts identical 90/90, max p difference 1.1e-13 |
| Last-digit counts and uniform chi-square p vs `chisq.test` | 90 | counts identical 90/90, max p difference 1.3e-13 |
| First- and second-digit probability vectors vs `benford.analysis` | 9 + 10 values | max difference 5.6e-17 and 2.8e-17 |
| Exact multinomial p (first digit), page vs independent R enumeration of all tables | 30 (n = 8, 12, 15) | max absolute difference 8.0e-15; enumerated probability mass equals 1 to 3e-15 |
| Monte-Carlo p (page B = 2e5, fixed seed) vs `chisq.test(simulate.p.value = TRUE, B = 2e5)` | 90 (3 tests x n of 30, 100, 300) | max absolute difference 0.0042; max abs z 2.65; 0 cases beyond 3 SE; mean z -0.19 |

BenfordTests and benford.analysis implement only the first digit (and the first two digits jointly, which is not the page's second-digit test), so the second-digit and last-digit p-values were checked against base `chisq.test` on independently extracted digits with `benford.analysis`'s second-digit probabilities. Pass criterion (p-values equal to 1e-6 for exact and asymptotic cases): **met**.

### Disagreements and faults found
1. **Documentation fault, fixed here.** The earlier text said exact enumeration applies for n <= 20 at k = 9. The enumeration cap is `C(n+k-1, k-1) <= 3e6`: n = 19 gives 2,220,075 tables (exact), n = 20 gives 3,108,105 so the page uses Monte Carlo at n = 20 (checked with `numCompositions`). Line corrected above. The "exact size of the nominal 5% test" table in section 1 (which includes n = 20) is the simulation script's own full enumeration, not the page path, and is unaffected.
2. **Design difference (not a bug, noted).** A value with a single significant digit that is not an integer of at least 10 (for example 5 or 0.5) has no second digit on the page and is excluded; `benford.analysis::extract.digits(..., number.of.digits = 2)` treats 5 and 0.5 as "50" and counts a second digit 0. Integers such as 50 or 7000 are counted as second digit 0 by both. The 90 comparison cases did not hit this, so the counts agreed.
3. No numerical disagreement of any kind was found in the p-value computations.

### The unexplained n = 300 cell (0.084): chance, not a defect
Re-run with 20,000 replicates (same generator `round(10^(1+4U))`, n = 300, through `screen()`): first-digit asymptotic rejection **0.0511** (1022/20000; binomial SE 0.0015), second-digit 0.0530, last-digit 0.0505. Control draws directly from exact Benford first-digit probabilities: 0.0495. Page Monte-Carlo first-digit p, B = 199, 3000 replicates: 0.0493. An independent R replicate (R RNG, 20,000 replicates, same generator): 0.0513; via `BenfordTests::chisq.benftest` (1000 replicates): 0.047. The 0.084 in the earlier table was 21/250 (R = 250); under a true rate of 0.051 that is a 2.4-SE excursion (SE 0.0139 at R = 250) that can arise among the roughly 36 cells of that table, so the earlier suspicion is resolved as sampling noise. A small real contribution cannot be fully excluded but is bounded: the generator's analytic first-digit distribution differs from Benford by at most 0.0024 (P(1) = 0.2986 vs 0.3010, from integer rounding of 2-digit values), which gives a noncentrality of 0.0090 at n = 300 and a true rejection probability of 0.0503 for the nominal 5% test (0.0495 by R simulation), consistent with the observed 0.0511.

Tests: `node --test tests/b9_benford_extra.test.cjs` 17/17 pass. Verdict: **claim HOLDS** (the first/second/last-digit p-values equal R to 1e-13; one wording fault corrected).
