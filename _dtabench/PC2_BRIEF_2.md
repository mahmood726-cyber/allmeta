# pc2 brief, addendum (24 Dec, after part 2)

Do these in addition to parts 3 and 4 of PC2_BRIEF.md, in this order, pushing after each.

A. Second-pass register rows (appended to _dtabench/dta_audit_register.md under "Second pass"): M31, M32, M33a-e, M34,
   B22, B23, B24a-b, B25, D9, D10, D11a-c, D12. Reproduce like part 2 (independent reference values; append to
   results/register_repro.csv). For M31 give mada's and metafor's (rma.mh on the same zero-free tables, measure "RR"
   laid out so that it is LR+ and LR-) SEs. For M34 use lme4::glmer bivariate binomial on AuditC. For D9 give package
   gradient, numerical gradient (numDeriv) and both intervals.
B. Run the three scripts _dtabench/scripts/cloud_candidates_{meta4diag,HSROC,CopulaREMADA}.R (written by reading the
   sources, never parsed by R: fix syntax slips but do not change what a candidate tests; if a candidate's own reference
   is wrong, say so). They write results/cloud_candidates_<pkg>.csv. Report REPRODUCED / NOT REPRODUCED / ERROR / SKIPPED
   per id. Candidates list with reasoning: results will be merged in the cloud.
C. Three questions on diagmeta: (1) in data(Schneider2017), does study "Schneider 2013" have 154 diseased (TP+FN) in ten
   rows and 155 at cutoffs 43, 44, 45? (2) run the page's simA example (10 studies; ask not needed: build any 10-study
   multi-cutoff set) with every cutoff + 100000 through diagmeta(model="CICS") and compare the REML criterion with the
   unshifted fit (the model is shift-invariant for CICS; a different criterion = lme4 stopped short); (3) quote lines
   around `var.nondiseased <- k / sum(w0.iv)` in the installed diagmeta.R.
D. Then continue parts 3 and 4 of the first brief (new targeted tests incl. optimiser and coverage simulations; refs JSON).
