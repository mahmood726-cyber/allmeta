# RBesT bench reproduction (pc2)

R 4.6.0 (2026-04-24), RBesT 1.12.2 (CRAN binary, Windows), private lib. Command: `Rscript rbest-bench/run_all.R rbest-bench/rows`. No MCMC rows were skipped; no row hung (whole run took under ~2 min).

Note: rows that print ERROR may be deliberate probes of RBesT error behaviour; I did not judge intent, only recorded what happened.

Rows: 82; ran: 64; error: 18

Read the two counts with care. A33 and A37 are comment-only scripts, so nothing was executed for them although they are counted as "ran". The errors for B27, C14 and C17 come from placeholder scripts (prose or `...`), not from RBesT. C09 returned `[1] 1`, which is the expected value: the register's claimed crash did not reproduce on this input.

| row | status | warnings | last output line / error |
|---|---|---|---|
| A01 | ran | 0 | [1] 3.533435 |
| A02 | ran | 0 | [1] 2.047705 |
| A03 | ran | 0 | [1] -0.5 |
| A04 | ran | 0 |   6.00   5.99   5.00  |
| A05 | ran | 0 | [1]  7.904483e-04 -2.190681e-02  2.220446e-16  2.190681e-02 -7.904483e-04 |
| A06 | error | 0 | ERROR: no sign change found in 1000 iterations  |
| A07 | ran | 0 | [1] 1.340781e+154 |
| A08 | ran | 0 | [1] -30.60775 |
| A09 | error | 0 | ERROR: Assertion on 'r' failed: Element 1 is not >= 0.  |
| A10 | ran | 0 | NULL |
| A11 | error | 0 | ERROR: argument is of length zero  |
| A12 | ran | 0 | 0.01104854  |
| A13 | ran | 0 | [1] "mean" "sd"   "2.5%" "2.5%" |
| A14 | ran | 1 | [1] NA |
| A15 | ran | 0 | 0 0  |
| A16 | ran | 0 | [1] 99.66292 |
| A17 | error | 0 | ERROR: At least one parameter of the beta mixtures is less than 1. |
| A18 | ran | 1 | [1] 0.7400000 0.7407285 |
| A19 | error | 0 | ERROR: could not find function "mixmode"  |
| A20 | ran | 0 | s   0   |
| A21 | ran | 0 | s  16.06653 |
| A22 | ran | 0 | b 1     |
| A23 | ran | 2 | b 14.0  20.0  |
| A24 | ran | 0 |   NOT YET SUPPORTED: Updating Gamma priors is not yet supported forexpdata. Sorry. |
| A25 | ran | 0 | [1] 5 2 |
| A26 | ran | 0 |   Assertion on 'sigma' failed: Must be of type 'number', not 'NULL'. |
| A27 | error | 0 | ERROR: Elements 1 of mix["a", ] > 0 are not true  |
| A28 | ran | 0 |   Assertion on 'n' failed: Must be of type 'integerish', not 'NULL'. |
| A29 | ran | 0 | [1] -2 |
| A30 | ran | 0 | [1] 0.02513137 0.49930421 0.97486621 |
| A31 | ran | 0 | [1] 0.9999664 |
| A32 | ran | 0 | [1] 1 |
| A33 | ran | 0 |  |
| A34 | ran | 2 | [1] 0.009949868 |
| A35 | ran | 0 | [1] 0 |
| A36 | ran | 0 | [1] -18.57556 |
| A37 | ran | 0 |  |
| B01 | ran | 0 | [1] 0.03357462 |
| B02 | ran | 0 | [1] -860.1962 |
| B03 | ran | 0 | b 8.785852 |
| B04 | ran | 0 | 'log Lik.' 702.3943 (df=5) |
| B05 | error | 0 | ERROR: N + Nc not greater than or equal to Ninit  |
| B06 | ran | 1 | s  1.0665345  0.5341191  0.6143552 |
| B07 | error | 0 | ERROR: argument is of length zero  |
| B08 | ran | 0 | [1] "foo" |
| B09 | ran | 2 | [3,] 0.000 |
| B10 | ran | 0 | 'log Lik.' 1570.373 (df=8) |
| B11 | ran | 0 | b 50.6115015  8.9648016 |
| B12 | ran | 0 |  |
| B13 | ran | 0 | s 9.253521e-01 3.012028e-06 |
| B14 | ran | 0 | [2,]  0.65972175 3.740504 |
| B15 | ran | 0 | 0.007855693 0.531602670  |
| B16 | ran | 2 |   NaN   NaN  |
| B17 | error | 0 | ERROR: Assertion on 'n' failed: Must be of type 'integerish', but element 1 is not in integer range.  |
| B18 | error | 0 | ERROR: Assertion on 'r' failed: Element 12 is not <= 10.  |
| B19 | ran | 0 | [1] 4.248354e-18 |
| B20 | error | 0 | ERROR: NAs are not allowed in subscripted assignments  |
| B21 | ran | 0 | b 1     |
| B22 | ran | 0 | s 0     |
| B23 | ran | 0 | b 1.055318 |
| B24 | ran | 1 | b 14.2029460  5.9061562 |
| B25 | error | 0 | ERROR: unused argument (maxIter = 10)  |
| B26 | ran | 0 | [1] 9 |
| B27 | error | 0 | ERROR: rbest-bench/rows/B27.R:2:6: unexpected symbol |
| C01 | ran | 0 | [1] 0.4809639 |
| C02 | ran | 0 |  [1] 21 21 21 21 21 21 21 21 21 21 21 21 21 21 21 21 21 21 21 21  0 |
| C03 | error | 0 | ERROR: For gaussian() family, 'sigma' must be specified (dispersion parameter).  |
| C04 | error | 0 | ERROR: missing value where TRUE/FALSE needed  |
| C05 | ran | 0 | [1] 1 |
| C06 | ran | 0 | [1] 0 |
| C07 | ran | 0 | [1] 67 68 70 71 72 73 |
| C08 | error | 0 | ERROR: Assertion on 'sigma1' failed: Must be of type 'number', not 'NULL'.  |
| C09 | ran | 0 | [1] 1 |
| C10 | ran | 0 | [1] 0.009606914 |
| C11 | ran | 0 | theta_resp_pred 25.6   24.7 9.82 13.7 24.7  41.1 |
| C12 | ran | 0 | -3.185565 -2.631462 -2.622549 -2.626282 -3.228492 -2.170082 -3.282553 -2.492858  |
| C13 | ran | 0 | theta_resp_pred  333    333 27.8  278 333   388 |
| C14 | error | 0 | ERROR: '...' used in an incorrect context  |
| C15 | ran | 0 | [1] 1 |
| C16 | ran | 0 | [1] 0 |
| C17 | error | 0 | ERROR: '...' used in an incorrect context  |
| C18 | ran | 0 | [1] 0 |
