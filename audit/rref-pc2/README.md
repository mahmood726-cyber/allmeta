# audit/rref-pc2: native-R references (pc2: R 4.6.0, JAGS 5.0.3)

Branch `claude/rref-pc2-scratch`. One folder per page, each with script, JSON output, log and README (with package versions).
Page code and R calls were not tuned to force agreement.

| Page | Reference | Comparisons | Headline |
|---|---|---|---|
| `robma/` | RoBMA 5.0.0 (JAGS) | 54 of 59 cases, 378 comparisons | 377/378 within 4 MCSE (with floors, see README); max abs diff ~1e-2 on probabilities. 5 cases not compared (4 rejected by RoBMA for sei < 1e-6; 1 non-converged). |
| `citation-dedup/` | ASySD 0.4.7 (GitHub) | 5 labelled sets | ASySD F1 higher on 4 of 5 sets; page higher only on SRSR. Labels come from ASySD's own project. |
| `nma-dose-response-app/` | dosresmeta, MBNMAdose | 8 data sets, log-linear + emax | Agent-restricted slopes: 44/48 match dosresmeta to 1e-13; 4 mismatches from the page dropping sparse Placebo arms. MBNMAdose log-linear: 51/51 within 4 MCSE. Emax: MBNMAdose often non-converged, descriptive only. hill/rcs/fp/auto/RE tau2 not run. |
| `mapriors/` | RBesT 1.12.2 gMAP | 85 configs | B1 765/765; A2 2111/2610 (quantile 1e-7 and ELIR 1e-6 tolerances fail; ELIR up to 21%). |

See each README for what could not run and why.
