# pc2 brief: DTA R package audit (thread "Audit DTA R packages and test allmeta", 24 Dec 2026)

Work in F:\claude-temp\dtabench (create). Use PowerShell. Private R library:
`$env:R_LIBS_USER="F:\claude-temp\dtabench\rlib"` (create; put it first in .libPaths()). R 4.6.x, JAGS 5.0.3 are installed.
Do NOT modify F:\allmeta's working tree or branches other than fetching; do scratch checkouts in
F:\claude-temp\dtabench\repo (git worktree or fresh clone of the scratch branch).
Post nothing to package maintainers; write no issue or email text. Evidence only.

## Part 1: install (current CRAN)
mada, bamdit, diagmeta, metafor, HSROC, lme4, rjags, R2jags, mvmeta, mvtnorm, altmeta, dtametasa,
CopulaREMADA, meta, metadat, numDeriv, and meta4diag (needs INLA: try
install.packages("INLA", repos=c(getOption("repos"), INLA="https://inla.r-inla-download.org/R/stable"), dep=TRUE);
if INLA cannot be installed in 20 minutes, skip meta4diag and say so). Record sessionInfo() and
packageVersion of each in results/sessionInfo.txt. Note whether each is the newest CRAN release.

## Part 2: reproduce the pasted register (59 rows)
Register: _dtabench/dta_audit_register.md (ids M1-M30 mada, B1-B21 bamdit, D1-D8 diagmeta; the bullets
of M26 are M26a-h, of D8 are D8a-d).
For EVERY row write an R snippet in scripts/repro_<pkg>.R that shows the claim or refutes it, and a line in
results/register_repro.csv with columns:
id, package, type (code|methodology), claim_short, status (reproduced|partly|not reproduced|by reading|not run),
package_value, reference_value, how_reference_derived, note.
Rules: never copy the register's "correct" value as truth: derive it independently (formula in the script,
metafor/base R, numerical integration, or a hand calculation) and say how. If the number differs from the
register's, record yours and mark "partly". "by reading" rows: quote file and line of the package source
(get source with download.packages(type="source") and untar). bamdit rows need JAGS runs: use short chains
(e.g. 2 chains x 4000) and set seeds; for B4-B6 show the prior/likelihood facts by simulation from the model
code as well as by reading. Save console output to results/<pkg>_output.txt.

## Part 3: new targeted tests (log ONLY defects reproduced or pointed to in code; no padding)
Packages: mada (anything the register missed), metafor bivariate DTA via rma.mv (struct="UN", long format)
and rma.glmm-free setups, lme4 glmer bivariate binomial (the "metandi" equivalent), HSROC (HSROC package, short
chains), meta4diag (if installed), dtametasa, CopulaREMADA, diagmeta, bamdit.
Test classes: (a) row order invariance (shuffle studies; shuffle long-format rows), (b) zero cells and
continuity correction (one zero cell; a zero in every study; double zero), (c) studies with sensitivity or
specificity exactly 0 or 1, (d) swapping the roles (TP<->TN, FN<->FP) must swap sens and spec exactly,
(e) NA handling (NA in one count), (f) k = 1, 2, 3 studies, (g) extreme correlation (true rho +-0.99; data on a
line) and tau2 = 0 boundaries, (h) SROC curve drawn only in the observed FPR range or extrapolated, AUC rule
vs numerical integration of the same curve, (i) optimiser starts and false convergence: for mada::reitsma
(ML and REML) and glmer compare the reported logLik with a direct maximisation of the same likelihood from
20 random starts (optim BFGS + Nelder-Mead; for reitsma write the bivariate normal (RE)ML likelihood directly;
for the binomial-normal model use adaptive Gauss-Hermite or a 2-d grid quadrature) on the six mada datasets
(AuditC, Dementia, IAQ, SAQ, skin_tests, smoking) plus 200 simulated datasets (k in 5,10,20; some sparse) and
report cases where the package optimum is worse by > 1e-4 logLik or converged flag hides it, (j) CI coverage
by simulation (>= 2000 replicates per setting, use all cores with parallel::parLapply): mada::reitsma summary
sens/spec CIs, glmer Wald CIs, madauni DOR CI, at k=5,10,20 with tau2 in (0, 0.25, 1) and n per group 20-200;
report coverage with Monte Carlo SE, (k) likelihood ratios / Fagan: mada's SummaryPts LR+/LR-/DOR vs the
ratio at the summary point and vs a delta-method value, (l) level argument (0.95 vs 95), misspelt options.
Write scripts/new_<topic>.R and results/new_findings.csv with columns:
No, severity (Critical|High|Medium|Low), type (code|methodology), package, version, function, defect, evidence,
location (file:line in source), how_found (ran|by reading|simulation). Each row must be reproducible from a
script in scripts/. Do not log register rows again (cite the id instead if a new fact extends one).

## Part 4: references for allmeta (will be compared with the JS pages in the cloud)
scripts/refs_for_allmeta.R writing results/refs_for_allmeta.json with, for each of the six mada datasets and
for 30 seeded simulated datasets (set.seed(20261224); k in 4..25; include 6 with zero cells and 4 with a study
of sens or spec = 1; write the datasets themselves into the JSON as TP,FN,FP,TN arrays):
 - mada::reitsma ML and REML: coefficients, vcov, Psi, logLik, summary sens/spec + CI, AUC and pAUC as mada
   prints, plus the EXACT area under the same RG-SROC curve over FPR (0,1) and over the observed FPR range by
   integrate(); HSROC parameters (Theta, Lambda, beta, sigma2theta, sigma2alpha) computed from the fit;
 - the directly maximised (RE)ML logLik from part 3(i) (best of 20 starts) and its parameter values;
 - lme4::glmer bivariate binomial-normal fit (nAGQ=1): fixed effects, vcov, VarCorr, logLik; and the best
   direct-maximised Laplace logLik if you built it;
 - mada::madauni DOR/posLR/negLR DSL and MH values and metafor equivalents (rma.mh on corrected tables as the
   page does; rma DL);
 - mada::madad per-study sens/spec with Wilson CIs, and Clopper-Pearson (binom.test);
 - Deeks funnel test (regression of lnDOR on 1/sqrt(ESS), weights ESS) computed by lm, with p;
 - positive and negative LR at the summary point with delta-method CI, and post-test probabilities for
   pre-test 0.1, 0.3, 0.5.

## Hand back
Commit scripts/ and results/ under _dtabench/ on branch claude/project-thread-bmg33o-scratch and push
(git push origin claude/project-thread-bmg33o-scratch). Push early and often: after part 2, after each
package of part 3, after part 4. If push is refused, say so and leave files in F:\claude-temp\dtabench.
Final message: counts (reproduced / partly / not / by reading), new findings count, anything not run and why.
