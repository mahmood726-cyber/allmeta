# DTA audit bench, pc2 summary (R 4.6.0; mada 0.5.12, bamdit 3.6.0, diagmeta 0.5-1, metafor 5.2-1, lme4 2.1-0)

## Register reproduction (results/register_repro.csv, 88 rows = 69 first pass + 19 second pass)
reproduced 73, partly 9, not reproduced 0, by reading 6 (rows marked "by reading" were not run).
Second pass (19 rows): 16 reproduced, D10 partly, D11a and D11c reproduced by reading the code (not run).
Notes: M34, B22, D9 numbers are mine, derived independently; where they differ from the register text the register numbers were not used as truth. D10: AUC deficit of DS/CIDS reproduced (0.62-0.69 vs 0.75-0.79) but not the 0.54/0.51 or "lowest AIC".

## Cloud candidates (results/cloud_candidates_*.csv): 25 run, 24 REPRODUCED, 1 NOT REPRODUCED (C-cop-4, see cloud_candidates_notes.md), 0 ERROR, 0 SKIPPED

## New findings (results/new_findings.csv): 10 rows (0 Critical, 0 High, 5 Medium counting 2 extension/methodology, 5 Low)
Included only if reproduced by running code or simulation. Candidates tested and dropped: glmer "false convergence" (my Laplace maximiser is unreliable at |rho|=1; lme4's own deviance at my optimum does not exceed glmer's logLik), SummaryPts "Mean" LR above plug-in (Jensen effect, by design), madauni k=1 (informative message), NA handling in glmer (lme4 identifiability message).

## Not run, and why
- dtametasa: "not available for this version of R" (CRAN); not installed.
- HSROC, meta4diag, CopulaREMADA: only the supplied cloud candidates were run; no class (a)-(l) batteries of my own beyond a small CopulaREMADA probe.
- bamdit/diagmeta: batteries for classes (a)(c)(d)(e)(f) only; no (g), (h), (i), (j), (k) for them.
- Class (i) glmer comparison: not usable (above). Class (i) for reitsma ML/REML: 182 of 206 datasets; 24 simulated sets errored in my harness ("missing value where TRUE/FALSE needed", all with zero cells; cause not diagnosed).
- Part 4: for sim21 the glmer block errored (same kind of NA), other fields are present. Exact area over observed FPR range uses the min/max of madad's FPRs, not mada's clip to [0.01, 0.99].
- Coverage (j): mada and glmer only, 9 settings, mu=(1.5,1.8), rho=0.3, n 20-200, 2000 replicates.
