# P68 pre-registration: the allmeta pet-peese page (PET, PEESE, the conditional PET-PEESE rule, trim-and-fill) checked against R (metafor)

Written 1 Dec 2026 (lane nr29/P68, Claude Opus 5.5) BEFORE any input of the grid below was generated, before the page was
run on any input, and before any R reference value was computed. Committed as the first commit of this archive. Everything
after that commit is a result or a dated amendment (section 10).

## 1. Question

Does the allmeta pet-peese web page give the same fixed-effect, PET, PEESE, conditional-selection and trim-and-fill results
as R (stats::lm, metafor::rma.uni, metafor::regtest, metafor::trimfill) on a pre-specified grid of inputs, including the
inputs where the conditional rule is close to its switching level, inputs with negative pooled effects, and boundary inputs?
This is an implementation-agreement question. Nothing here tests whether PET-PEESE corrects publication bias.

## 2. Systems compared

### 2.1 The page (system under test)
- allmeta `pet-peese/index.html`, git blob 18ee8596cab882fdb5e457e0c8f9a135161f152d, last changed by allmeta commit
  464097c995285bc492de62a91a2ac7428ed46b15 (15 Nov 2026). Live allmeta main on 1 Dec 2026 = 2161cd4bbe2a7f0fa7ae62017ef47b770a6bf7b4
  (`gh api repos/mahmood726-cyber/allmeta/commits/main`, 04:35:54 UTC).
- Snapshot in `app/` = `git -C F:/allmeta archive 8eaf160aea240e05300c2b10b5a69de72f082972 pet-peese shared hub`. The local
  F:/allmeta clone does not hold 2161cd4b (nothing may be written to F:, so no fetch). Equality with live was checked with
  `gh api`: tree `pet-peese` a804c38f... and tree `hub` 6f9c92b5... are identical at 8eaf160a and at 2161cd4b; the compare
  8eaf160a...2161cd4b (33 commits ahead, 0 behind) changes exactly one file under `shared/`, `shared/spec-collapse.js`, which
  pet-peese/index.html does not load (its script tags list 18 `shared/` and `hub/shared/` files, not that one). Blobs of
  `pet-peese/index.html`, `shared/upper-tail.js`, `shared/ma-studies-v1.js` are equal at both commits (`gh api contents`).
  sha256 of the snapshot page = 602c248b6c6623746744891400919dd6e1f9e8849b8dd9d346b67dd3bca87344.
- What the page computes (read from the source of that blob, lines cited for the snapshot file):
  - Input (143-149): one study per line, split on `[\s,]+`; a line is kept only if its first two fields parse as finite
    numbers and the second (SE) is > 0; other lines are dropped silently. Fewer than 3 kept lines: "Need at least 3 studies."
  - FE row (152-158): inverse-variance mean, SE = sqrt(1/sum w), CI mean +- qnorm(0.975)·SE, two-sided normal p.
  - PET / PEESE (167-185, 248-256): weighted least squares of effect on SE (PET) or on SE^2 (PEESE), weights 1/SE^2,
    centred form; residual variance = weighted RSS/(k-2); intercept and slope with SEs. "Not identified" (all coefficients
    NaN) when sqrt(Sxx) < 1e-7·sqrt(sum w x^2) (the rule documented as lm's).
  - Displayed PET/PEESE intercept p (369, 372): two-sided t, df k-2, by the page's own incomplete-beta `pt2`.
    Displayed PET/PEESE intercept CI (364, 369, 372): intercept +- qt(0.975, k-2)·SE, qt by bisection on `AlmTail.ptUpper`.
  - Conditional rule (349-361), stated exactly: d = +1 if the FE mean >= 0, else -1. t = PET intercept / its SE.
    If d·t > 0, p1 = (two-sided t p, df k-2)/2; otherwise p1 = 0.5. The page states "PEESE" when p1 < alpha (strictly),
    otherwise "PET"; "not available" when PET is not identified. alpha = parseFloat of the threshold box, or 0.10 when that
    parses to a falsy value (329). The page displays the label only, not a numeric "selected estimate".
  - Trim-and-fill (269-305): documented as metafor::trimfill on the FE model; side from the sign of the PET slope; L0 or R0;
    refused when PET is not identified. Displayed: k0 in the row label, estimate, SE, CI, p of the filled FE model.
  - Funnel plot (394-434): PET and PEESE overlays are each drawn as ONE straight segment from SE = 0 to SE = 1.1·max(SE),
    endpoint effect b0 + b1·SE for BOTH lines (417). For PEESE the fitted model is b0 + b1·SE^2, so the source predicts that
    the PEESE overlay's far endpoint will not equal the PEESE prediction (known before registration; checked in block C).
  - Export `__almResults()` (498-531): FE mean/SE/CI/p, PET and PEESE b0, SE(b0), b1, two-sided p; no CI, no selection,
    no trim-and-fill.
  - Verify in R (616-627): sends the analysed studies with method FE / test z to the allmeta webr-validator, which states for
    this page that only the "FE meta-analysis" row is checked and "the PET, PEESE and trim-and-fill rows are not checked
    here" (webr-validator/index.html at 8eaf160a). The page writes no R script of its own.
- Codex's read-only feasibility draft (C:/rmfw/out/C8/R20.md) was checked line by line against this blob before writing this
  protocol. Outdated in that draft (it read an older checkout): regression CIs now use t(k-2), not z (commit 78b5238d);
  trim-and-fill side now comes from the PET slope, not signed ranks (78b5238d); a not-identified check now exists (464097c9);
  Verify in R now sends the analysed rows with FE/z. Still true: FE direction rule, the 0.5 shortcut, strict `<`, the PEESE
  overlay drawn in SE, the export omissions, the minimum of 3 studies.

### 2.2 R reference
- R 4.6.0, metafor 5.2.1 (pc2), `Rscript --vanilla`; versions printed into every result file; a different version is
  recorded, not a stop.
- FE row: `rma.uni(yi, sei = se, method = "FE", test = "z")`: b, se, ci.lb, ci.ub, pval.
- PET: `fit <- lm(yi ~ se, weights = 1/se^2)`; PEESE: `lm(yi ~ I(se^2), weights = 1/se^2)`. Intercept, slope and their SEs
  from `summary(fit)$coefficients`; two-sided intercept p = `Pr(>|t|)` of the intercept; CI = `confint(fit)[1, ]`.
  Cross-check inside R (reference self-check, must agree to 1e-12 relative or the reference stops):
  `regtest(rma.uni(yi, sei = se, method = "FE"), model = "lm", predictor = "sei" / "vi", ret.fit = TRUE)$fit` coefficients.
  (regtest's own zval/pval test the slope, not the intercept, and are NOT used for the page's intercept p.)
- Conditional rule in R (same convention as the page, written independently): d = +1 if FE b >= 0 else -1;
  p1 = pt(d·t, k-2, lower.tail = FALSE) (the exact one-sided p in direction d); selected = "PEESE" if p1 < alpha else "PET".
  When d·t <= 0 the exact p1 is >= 0.5 and the page's 0.5 gives the same decision for every alpha <= 0.5, so the label is
  comparable; p1 itself is not displayed by the page and is not scored.
- Identified: R calls a model identified when `coef(fit)[2]` is not NA.
- Trim-and-fill: `trimfill(rma.uni(yi, sei = se, method = "FE"), estimator = "L0"/"R0")`: k0, side, b, se, ci.lb, ci.ub,
  pval, and the filled yi (for the plot range).

## 3. Inputs

### 3.1 Main grid (160 configurations), generated by `R/gen_inputs.R`, seed 20261201
- k in {3, 5, 10, 30}; SE pattern P in {moderate: se = runif(k, 0.05, 0.25); wide: se = exp(runif(k, log 0.02, log 0.80))}.
  For each (k, P), in the order k then P: draw se, then e = rnorm(k, 0, se); y0 = 1.5·se + e.
  Fit lm(y0 ~ se, weights 1/se^2): intercept a0, intercept SE s0. u = y0 - a0 (same residuals and s0, intercept 0).
- Regime R (target one-sided p of the PET intercept in the effect direction): weak 0.40; below 0.8·alpha; above
  1.25·alpha; strong 0.001; opposite: intercept against the effect direction with |t| = qt(0.80, k-2).
  t_R = qt(1 - p_R, k-2); b0 = t_R·s0 (opposite: b0 = -qt(0.80, k-2)·s0).
  y = u + b0 + c·se, c >= 0 the smallest value making the FE mean >= 0.05: c = max(0, (0.05 - m0)/wmean(se)), m0 = FE mean
  of u + b0, wmean with weights 1/se^2. Adding c·se changes only the slope, so the intercept t is exactly t_R.
- Sign S in {+, -}: for "-" every y is negated (a mirror image; every result changes sign, decisions must not change).
- alpha in {0.05, 0.10}; trim-and-fill estimator L0 when alpha = 0.10, R0 when alpha = 0.05 (fixed now).
- 4 x 2 x 5 x 2 x 2 = 160 configurations. Input text: one line per study, `sprintf("%.17g, %.17g", y, se)` (round-trips
  exactly into a JavaScript double). R reads the same text files.
- Worked examples (2, scored like the grid, alpha 0.10, L0): the page's built-in 10-study example (lines 85-94) and the
  page's own test fixture `pet-peese/tests/fixtures/petpeese-tiny.csv` (8 studies). Total 162 scored configurations.
- `expected/inputs_manifest.csv` keeps the sha256 of every input file; `validate.R` regenerates the inputs and stops if any
  hash differs.

### 3.2 Boundary set (block D; expected behaviour fixed now)
| id | input | expected |
|---|---|---|
| D1 | 2 valid lines | "Need at least 3 studies.", no numeric row |
| D2 | 5 valid lines plus `0.1, 0`, `0.2, -0.1`, `abc, 0.1` | the 3 bad lines dropped; FE/PET/PEESE/decision = R on the 5 valid lines (block A rules) |
| D3 | 5 lines, every SE = 0.1 | PET and PEESE "not identified", label "not available", trim-and-fill "not computed"; FE row = R; R: slope NA |
| D4 | 5 lines, SE = 0.1·(1 + i·1e-9) | identified status equal to R's (NA slope -> not identified) |
| D5 | 5 lines, SE = 0.1·(1 + i·1e-4) | identified; block A agreement with R |
| D6 | 5 lines exactly on y = 0.1 + 2·se | descriptive only (no expectation; R warns of an essentially perfect fit) |
| D7 | 5 lines with decimal commas, `0,20 0,10` | the page refuses or warns; reading `0,20 0,10` as effect 0, SE 20 without a message is recorded as a page defect |
| D8 | threshold box "0" | the page refuses or states the level used; silently using 0.10 is recorded as a page defect |
| D9 | threshold box "5" (a percent typed as a number) | the page refuses or warns; silently using alpha = 5 (every identified run "PEESE") is recorded as a page defect |
Block D is reported as n of 9 meeting the expectation (D6 descriptive, so of 8), with each outcome named. It is not in the gate.

## 4. Procedure

1. `Rscript --vanilla R/gen_inputs.R` -> `inputs/*.txt`, `inputs/configs.csv`, `expected/inputs_manifest.csv`.
2. `Rscript --vanilla R/reference.R` -> `results/reference.json` (all R values, full precision, with versions).
3. `node harness/run_page.cjs` -> serves `app/` on 127.0.0.1 (a local Node static server), opens
   `pet-peese/index.html` in Chrome 158 (headless, playwright-core 1.65.0), and for each configuration sets the input box,
   the threshold box and the estimator, presses Run, and reads (a) the displayed results table and conditional note as text,
   (b) the page's own objects `_almLastFE()`, `_almLastPET()`, `_almLastPEESE()` and `__almResults()` at full precision,
   (c) the funnel SVG line and circle attributes, (d) the page's `qt975(df)` for df 1, 3, 8, 28. -> `results/page.json`.
   The harness never computes a result itself; it only reads.
4. `Rscript --vanilla R/score.R` -> `results/checks.csv` (one row per check) and the gate lines.
5. Planted defects (section 7): `node harness/run_page.cjs --mutant Mi` runs a mutated COPY of the page on the same inputs;
   `score.R` scores it against the same reference.
6. Fresh copy: `git clone` of the results commit into a new folder; `Rscript --vanilla R/validate.R --all` repeats 1-5 from
   nothing and must give the same counts and verdicts.

## 5. Checks and counts

### 5.1 Block A (PRIMARY, gated): per configuration 31 checks
- Full precision (15): FE mean, SE, CI lower, CI upper, p; PET b0, b1, SE(b0), SE(b1), two-sided intercept p
  (`__almResults().pet_p`); the same five for PEESE.
- Displayed (15): the FE, PET intercept and PEESE intercept rows, five cells each (estimate, SE, CI lower, CI upper, p).
- Decision (1): the conditional label (PET / PEESE / not available) equals R's.
- 162 configurations x 31 = 5,022; plus 4 `qt975` checks = 5,026 block-A checks.

### 5.2 Block B (trim-and-fill, secondary, reported with its own verdict): per configuration 6 checks
- k0 (from the row label, exact) and the displayed estimate, SE, CI lower, CI upper, p. 162 x 6 = 972.

### 5.3 Block C (funnel overlays, secondary, own verdict): per configuration 5 checks
- PET segment: x at SE = 0 equals the PET prediction b0, x at SE = 1.1·max(SE) equals b0 + b1·SE_max.
- PEESE segment: x at SE = 0 equals b0; x at the far end equals the PEESE prediction b0 + b1·SE_max^2.
- Number of imputed-study circles equals R's k0.
- x pixel expected = 60 + (e - xmin)/(xmax - xmin)·510 with xmin/xmax = min/max of the observed and R-imputed effects -/+ 0.1
  (the page's own axis rule, lines 396-403). 162 x 5 = 810. Configurations where the page skips a line (b1 not finite or 0)
  are scored "not drawn" and fail.

### 5.4 Block D: section 3.2.

## 6. Tolerances (fixed now)
- Full-precision estimates, SEs, CI limits, slopes: |page - R| <= 1e-9·max(1, |R|).
- Full-precision p-values: pass if |page - R| <= 1e-8 OR |page - R| <= 1e-6·R.
- Displayed numbers (3 decimals): |displayed - R| <= 0.0005 + 1e-12. Displayed "<0.001" passes iff R p < 0.001·(1 + 1e-9).
  "—" passes only if the R value is NA/not finite.
- Labels, k0 and circle counts: exact.
- Plot x coordinates: |page - expected| <= 1e-6 pixel.
- No tolerance is widened after results. A failing check is reported, not re-defined.

## 7. Planted defects (each must make block A, or block B for M7, fail; otherwise the gate fails)
Each mutation is one exact text substitution in a copy of `app/pet-peese/index.html`; the harness asserts it matches
exactly once. Listed in `expected/planted_defects.json`.
| id | defect | substitution |
|---|---|---|
| M1 | PEESE on SE instead of SE^2 | `const xs2 = rows.map(r => r.se * r.se);` -> `const xs2 = rows.map(r => r.se);` |
| M2 | residual variance over k, not k-2 | `const sigma2 = rss / (n - 2);` -> `const sigma2 = rss / n;` |
| M3 | normal, not t, intercept CI | `const tq = qt975(pet.n - 2);` -> `const tq = Z975;` |
| M4 | two-sided p used for the switch | `(pt2(petZ, pet.n - 2) / 2) : 0.5` -> `(pt2(petZ, pet.n - 2)) : 0.5` |
| M5 | direction forced positive | `const direction = fe.mean >= 0 ? 1 : -1;` -> `const direction = 1;` |
| M6 | inverse-SE weights for PET/PEESE | `const ws = rows.map(r => 1 / (r.se * r.se));` -> `const ws = rows.map(r => 1 / r.se);` |
| M7 | R0 off by one (block B) | `k0new = (k - maxNeg) - 1;` -> `k0new = (k - maxNeg);` |
"Detected" = at least one check of the named block fails on the mutant that passes on the unmutated page.

## 8. Gate rule
GATE PASS requires all of: (1) inputs regenerate with identical hashes; (2) the R reference self-check passes; (3) every one of
the 5,026 block-A checks passes; (4) M1-M6 each detected by block A and M7 by block B; (5) the fresh-copy run reproduces the
counts of every block and every mutant verdict. Missing outputs, a mutation that does not apply exactly once, or an R/package
error = GATE FAIL (not a skip). Blocks B, C and D are counted and reported with their own pass counts; their failures are page
findings, not gate failures. Repair cap: if the harness (not the page) is wrong, at most two dated harness fixes, each recorded
in section 10 with the reason, and the full run repeated.

## 9. Scope and known limits (to state in the paper)
- Constructed inputs, not real meta-analyses; the grid tests the arithmetic and the decision rule, not bias correction.
- The page's one-sided switching p is internal; only its decision (label) is scored. The page shows no selected estimate.
- The page was run in Chrome on a local copy (bytes equal to the live blob); a live-page check is descriptive.
- Random-effects versions of PET/PEESE, other significance conventions (two-sided, z) and Peters/Egger tests are out of scope.

## 10. Amendments
### H1 (1 Dec 2026, harness fix 1 of at most 2; not a change of protocol)
The first scoring of the first page run (commit after 122916e) read R's empty list of filled studies (trim-and-fill k0 = 0)
as NA, so the block-C axis range was NA for the 10 configurations with k0 = 0 and their 40 overlay checks failed with
expected value NA. Fix: an empty filled-study list is an empty vector. No tolerance, input, check or expectation changed; the
full run (inputs check, reference, page, scoring, mutants) is repeated after this fix. The same commit records the D6
descriptive row as NA (not counted), as PREREG 3.2 already states.

### H2 (1 Dec 2026, harness fix 2 of at most 2 - the last one allowed; not a change of protocol)
Made after the first full run (unmutated page and M1-M7, commits 7936e34 / after 4f0290f) and a read-only Codex check of the
harness against this protocol (C:/rmfw/out/C9/P68_codex_check_harness.md, GPT-6, END-OF-CHECK). Every result is re-run after it.
1. Snapshot bytes. `git archive` on the read-only F:/allmeta clone applied core.autocrlf=true, so `app/` held CRLF line endings,
   while the allmeta blob and the bytes GitHub Pages serves are LF (served sha256 329c15de10106852c3339c6ac4b5603d1b38c9c0585786c4dfb550fee2b6f98e
   = blob 18ee8596 = `tr -d '\r'` of the first snapshot). `app/` is re-extracted with `git -c core.autocrlf=false -c core.eol=lf archive` from the
   same commit, so the page that is scored is byte-identical to the live page. Section 2.1's sha256 of the snapshot page becomes
   329c15de...f98e (the earlier 602c248b... was the CRLF copy).
2. Reference self-check made strictly relative, as section 2.2 states (was 1e-12·max(1, |coefficient|)).
3. Boundary block D: D2 and D5 now use all 31 block-A checks (the helper had omitted the two full-precision FE CI limits);
   D3 now also requires all FE full-precision and displayed values equal to R, and the displayed PET/PEESE rows to say "not
   identified"; D4 compares PET and PEESE identification and fails on a missing status; D7 and D9 are met when the page refuses
   (no numeric FE row) or shows any note other than its standing conditional note and the k < 5 power note; D8 is met on
   refusal, such a note, or a conditional note naming the level actually used (0.1). The expectations of section 3.2 are unchanged;
   only the keyword tests that implemented them are replaced by these explicit ones.
4. Block C: the two endpoint checks per overlay now also require the endpoint's SE position (y = 20 at SE = 0, y = 260 at
   1.1·max SE). Counts unchanged (5 per configuration).
5. Totals are enforced by `R/validate.R` (block A must be 5,026 of 5,026; blocks B, C, D must have 972, 810 and 8 checks), and
   the harness also records each imputed circle's position (not scored).
No tolerance, input, expectation, planted defect or gate condition changed. (The first H2 commit had a misplaced bracket in
R/reference.R; the first --all run stopped at the reference step, before any page run, and was restarted after the correction.)

### H2b (1 Dec 2026, corrections to the H2 code; disclosed as exceeding the literal repair cap)
The first full run after H2 (results/validate_all_run2.log, GATE PASS as then coded) showed block B at 810 of 972, against 972
of 972 in run 1 with the pre-H2 scorer. Root cause: the H2 scorer file was written through a shell here-document that turned
the replacement string backslash-backslash-1 into backslash-1 (which R reads as the octal character 001), so the trim-and-fill k0 read from the row label was NA in all 162
configurations. A second defect in the new validate.R: it counted a planted defect as detected when its block had any failure;
section 7 defines detection as a check that fails on the mutant AND passes on the unmutated page. Both are corrected (score.R
k0 parse; validate.R detection by per-check comparison with the unmutated run) and validate.R now also checks that app/ equals
the allmeta blobs. These corrections make the code do what sections 5.2 and 7 already say; nothing in the protocol changes.
They are a third harness change, beyond the cap of two in section 8; this is stated in the paper's methods. The run-2 captures
are re-scored, and the fresh-copy run (section 4.6) repeats everything from nothing on the corrected code.
