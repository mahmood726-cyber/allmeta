# IPDfromKM 0.1.10 (R 4.6.0) on the same 100 replicates per scenario (run on pc2, 26 Dec 2026)

`run-ipdfromkm.R` on cases.json, 1,100 cases, no failures. IPDfromKM and the page (km-guyot-v1.js, `compare-js-first100.mjs`) give the same numbers to the printed
digits in every scenario, so each row is shown once. Raw output: ipdfromkm-summary.csv (R 4.6.0, IPDfromKM 0.1.10, survival 3.8.6). The survMaxAE column there is the mean per-replicate largest curve error, not the overall largest. Source of the table: the pc2 run report (files in S:\claude-b5-check\p2197, `ipdfromkm-summary.csv`).
Errors are reconstruction minus truth; the page's "match reported total" option was not part of this run.

| Scenario | survival RMSE | log-HR bias | mean abs log-HR error | events signed | median abs error (months, where reached) |
|---|---|---|---|---|---|
| S1 reference | 0.0091 | -0.0007 | 0.0073 | -4.34 | 0.54 |
| S2 small trial | 0.0159 | 0.0203 | 0.0346 | -0.76 | 1.02 |
| S3 few events | 0.0042 | 0.0020 | 0.0244 | -0.20 | not reached |
| S4 sparse at-risk | 0.0091 | 0.0000 | 0.0064 | -3.04 | 0.50 |
| S5 start N only | 0.0091 | -0.0009 | 0.0049 | -0.08 | 0.52 |
| S5t start N + total | 0.0093 | 0.0002 | 0.0294 | -28.05 | 0.58 |
| S6 noisy reading | 0.0118 | 0.0008 | 0.0210 | -3.92 | 0.68 |
| S7 coarse reading | 0.0296 | -0.0031 | 0.0123 | -11.60 | 1.49 |
| S8 heavy early dropout | 0.0098 | 0.0015 | 0.0111 | -3.35 | 0.53 |
| S9 crossing hazards | 0.0103 | 0.0126 | 0.0139 | -5.21 | 0.58 |
| S10 small sparse few events | 0.0050 | -0.0029 | 0.0100 | 0.00 | not reached |

Reading: the errors in the 1,000-replicate run come from the method, not from the page; the R package makes the same ones on the same curves.
IPDfromKM given the true total events with only the starting N is 28.05 events short on average (0.08 short without the total), and its log-HR error
rises from 0.0049 to 0.0294, as the page does. (Table values for the median come from the 100-replicate run; the page's 1,000-replicate medians are in SUMMARY.md.)
