# B3 and B5 use cases: R validation (lane uc-b3-b5, 23 Dec 2026)

Real R run: R 4.6.0, metafor 5.2.1, meta 8.5.0, metasens 1.5.3, puniform 0.2.8, IPDfromKM 0.1.10, survival 3.8.6, survRM2 1.0.5.

| File | What it does |
|---|---|
| `hackshaw1998.csv` | the 37 studies (yi, sei) printed in the B3 draft, Extended Data |
| `b3_validate.R`, `b3_validate_output.txt`, `b3_validate_table.csv` | B3: Egger, Thompson-Sharp, rank, trim-and-fill (metafor and meta), selection model, fail-safe N, excess significance, PET and PEESE, limit meta-analysis, Copas, funnel-plot Egger; 92 comparisons |
| `pcurve-check-page-export.R`, `pcurve_check_output.txt` | B3 p-curve and p-uniform: the page's own exported script, run unmodified (puniform 0.2.8 for p-uniform) |
| `km_page_engine.cjs` | runs the page's reconstruction engine (`shared/km-guyot-v1.js`) in node on the stored two-arm curve and writes `ipd_arm1_page.csv`, `ipd_arm2_page.csv` |
| `b5_validate.R`, `b5_validate_output.txt`, `b5_validate_table.csv` | B5: IPDfromKM, survfit medians, coxph and survdiff hazard ratio, survRM2 rmst2 at tau 24, 36, 40, and the restricted-mean page example against metafor; 79 comparisons |

"Page" values are the values recorded from page runs in the B3 and B5 drafts (22 Dec); for p-curve they are the full-precision values inside the page's exported script; for the reconstruction they are the page engine's own output re-run here. Run: `Rscript b3_validate.R`, `node km_page_engine.cjs && Rscript b5_validate.R` from this folder.

## Result
B3: 92 of 92 agree, B5: 79 of 79 agree, p-curve script: MATCH 17/17, at the stated tolerances (the table has one tolerance per row, half a unit of the last digit the page shows).

## Things worth knowing
1. p-uniform: page 0.738285 (CI -1.466452 to 2.112112) vs puniform 0.738369 (-1.466477 to 2.112146). Differences 8e-5, 2e-5, 3e-5, inside the page script's tolerance (5e-4) but not identical, probably the optimiser. L0 and p equal to 12 digits.
2. The p-curve skew and flatness tests have no CRAN package. The R side of those rows is the page script's own base-R formulas (Simonsohn, Nelson, Simmons 2014), run here. That is agreement of R code with the page's JavaScript, not a package comparison.
3. REML tolerance: metafor 5.2.1 / meta 8.5.0 stop REML at tau2 0.0223952 (default threshold 1e-5); the converged value is 0.0223945 and equals the stored value. Limit-meta REML rows are compared at threshold 1e-12. With default settings they differ from the stored values by about 1e-6 (not a page fault).
4. Prediction intervals: matched with t on k-1 df computed by hand (metafor `predict()` of a default fit is z-based). The trim-and-fill PI uses 44 studies, 43 df.
5. rmst-ma six-trial example: metafor REML tau2 is 6.1e-6, the page shows 0 (known boundary behaviour, noted in the repo's own spec). Pooled estimate agrees to 5e-6.
6. Two-arm HR and RMST are identical on R's own IPDfromKM pseudo-IPD and on the page engine's pseudo-IPD: max time difference 0, 0 status differences.
7. Not validated: the LFK index (funnel-plot page; no R package here), the p-curve bin percentages, copas sensitivity table rows other than the main fit, registry-pubbias (not run), 2x2 tests (Peters, Harbord), and the stored-fixture-only options of each panel.
