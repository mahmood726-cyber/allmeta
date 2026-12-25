# ELIR third computation (MPFR) for the mapriors run

Question: where the page's ELIR ESS and RBesT's `ess(method="elir")` differ by more than 1e-6, which side is right?

**Third value.** `third.R` (R 4.6.0, Rmpfr 1.1.3, gmp 0.7.5.1, 256-bit MPFR) integrates the ELIR definition on the *stored RBesT mixtures* of
`../gmap_ref.json` (MAP and robust0.2, all 85 configs = 170 mixtures). No code from the page or RBesT is used; no `third.R` existed in the repo, so it was written here following PREREG A4.
- beta: ELIR = integral over (0,1) of f(p) * (-d2 log f / dp2) * p(1-p) dp, on v = logit p (dp = p q dv). Core v in [-50,50]; tails v = +/-(50 + e^w), w up to 31 (|v| ~ 3e13, where the floor components' p^1e-8 factor has decayed to e^-1e5). The integrand is evaluated in log-scale (exact, no asymptotic approximation), so p^d never underflows.
- normal: ELIR = sigma^2 * integral of f(x) * (-d2 log f / dx2) dx over [min(m-40s), max(m+40s)], sigma = `priors$sigma` stored for the config.
- Adaptive Gauss-Legendre with bisection until 30-node and 61-node results agree to 1e-14 relative; all 170 rows converged (`integ_unconverged` false for all).
- Also computed: the beta integral restricted to |logit p| <= 745 (what RBesT's double-precision p, 1-p can represent), to flag the constrain_gt1 floor case.
- Tolerance as in compare.cjs: |x - y| / max(1, |y|) <= 1e-6. Page and RBesT values are those in `../compare_results.json`.

Files: `third.R`, `part_1/29/58.json` (raw), `run_*.log`, `classify.cjs`, `elir_third_classified.json` (all 170 rows + verdicts).

## Result
Rows where page and RBesT differ by more than 1e-6: **77** (41 MAP + 36 robust0.2, the same counts as the main README).

| Verdict | Rows |
|---|---|
| page within 1e-6 of third, RBesT not | **77** |
| RBesT within 1e-6, page not | 0 |
| both / neither | 0 / 0 |

- Largest page vs third: **8.8e-11** relative (bin_k3_p0.05_s1.5 robust0.2); over all 170 rows the page is within 8.8e-11.
- Largest RBesT vs third: **0.270** relative (P1_allzero robust0.2: page 84.2527, third 84.2527, RBesT 106.9957). Smallest RBesT miss among the 77: 1.3e-6.
- The 93 rows where page and RBesT agree: both within 1e-6 of third (max RBesT 4.7e-7).
- **Floor-case flag** (RBesT value within 1e-6 of the |logit p| <= 745 integral, page not): 10 rows (colitis, bin_k2_p0.2_s0, bin_k2_p0.2_s0.3, bin_k3_p0.05_s0, bin_k3_p0.05_s0.3; MAP and robust each), all with a component at the constrain_gt1 floor a or b = 1 + 1e-8. There the whole page-RBesT gap (up to ~1%) is integrand mass beyond what doubles can represent; whether ELIR should include it is a definitional question. A further 18 rows miss the restricted integral by more than 1e-6 but still have more than half of their page-RBesT gap from that same mass (so 28 rows in all; computed as (RBesT - third)/(restricted - third) between 0.5 and 1.5). The other 49 rows are not mostly explained by the floor and are RBesT integration error (largest 27%).

So on this run the page's ELIR is the accurate one by the pre-registered rule (consistent with PREREG A7); the "differs by up to 21%" in the main README is on RBesT's side, not the page's. The "ELIR misses" in the A2 gate remain failures against RBesT as the reference, but are attributable to RBesT. Caveat: the third computation uses the same definition (RBesT 1.12 formula as stated in the task and PREREG), so it settles numerical accuracy, not whether that definition is the right one. The page was not changed.
