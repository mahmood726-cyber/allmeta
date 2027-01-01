# Empirical-likelihood meta-analysis under a Copas-like selection model (Li, Liu, Li, Qin, arXiv:2507.13615, 2025)

Draft, `shared/el-copas.js`. Independent implementation from the printed formulas (1)-(9), (11) and the Section 2.5 algorithm. No authors' code was found or read.

## What it does
- Conditional fit of (g1, g2, rho, tau, theta) by direct multi-start Nelder-Mead on the conditional log-likelihood (the paper uses the EM algorithm of Ning et al. 2017, not implemented here).
- Full profile likelihood (paper Section 2.2) with (g1, g2) held at the conditional maximum, as the paper does; alpha, N, rho, tau, theta maximised; Owen log* with c_n = n.
- Profile likelihood-ratio intervals (chi-square 1 cut-off) for theta, tau, rho, N. N is real-valued via lgamma.
- Option `gamma12: [g1, g2]` to fix the selection parameters (sensitivity analysis).

## Checked
- Full and conditional log-likelihood equal an independently written brute-force evaluation (own normal cdf, own empirical-likelihood solver, integer factorials) to 1e-7 at several parameter points on a made-up dataset.
- With (g1, g2) fixed, a brute-force grid + random search over (alpha, rho, tau, theta, integer N) does not beat the library maximum, and the library value is within 0.1 of it.
- Premature-birth data (14 trials; log OR and precision 1/SE, taken from Table 3 of arXiv:2508.17716, CC BY 4.0, which reuses Copas & Jackson 2004 Table 1): with s = 1/precision the unadjusted fixed-effect log OR is -0.4759, which is the -0.476 printed for both methods in Table 3 of 2507.13615. This checks the data and the s convention only; it is not an output of this method.
- Fixing (g1, g2) at their true values on 100 simulated samples (paper setting N0 = 50, (g1,g2) = (-0.6, 0.8), theta 0.4, tau 0.5, rho 0.8; s* = |N(0.25, 0.5)|, 0.5 read as an SD; seeded, loosely following the paper's design): mean theta-hat 0.43, tau-hat 0.48, N-hat 48.9 (true 0.4, 0.5, 50); the unadjusted mean of published effects is 0.52. Only 100 replications, no coverage study.

## Not reproduced
- Table 3 numbers for the premature-birth data: theta -0.476, tau 0, rho -0.977 (CL) / -0.837 (FL), N 23 (CL) / 16 (FL), the FL intervals for theta [-0.760, -0.244], rho [-1, -0.025], N [13, 20]. The library on the same data gives theta -0.338, tau 0, rho at the bound (-1), N 22.2 (CL) / 21.5 (FL), intervals theta [-0.400, -0.205], rho [-1, -0.898], N [15.5, 32.4]. The likelihood is very flat in (g1, g2); the parameter values printed in the paper have a lower conditional log-likelihood in my implementation (4.72 at the best (g1,g2)) than the maximum found here (6.61), so the paper's fit is a different point on the plateau (EM vs direct search, data rounding, or a different convention). The cause was not pinned down.
- Table 3 caption mentions lung cancer data; no lung cancer results are printed in the text, so nothing to check there.
- Simulation Tables 1-2 (paper: full-likelihood theta bias about 0, coverage near 95%) were not reproduced. With (g1, g2) estimated from the conditional likelihood (100 replications, same setting) the mean theta-hat was 0.22 and N-hat was unstable (some fits with Phi near 0 gave huge or infinite N). With true (g1, g2) it behaved sensibly (above). So the fragile step is estimating (g1, g2), as the paper itself warns.
- Observation: with (g1, g2) fixed, h2 is the only part of the likelihood that involves (rho, tau, theta), so the full and conditional estimates of those three are identical by construction (tested). The paper's simulation tables and Table 3 (rho differs between CL and FL) show differences, so the paper's procedure must differ in some undisclosed way from what is described.
- No coverage or MSE comparison with the conditional method was run; nothing here supports a claim of better accuracy than other methods.

## R check
- CRAN mirror: metasens exports `copas` (Copas selection model with fixed-selection sensitivity grid, conditional likelihood); metafor has `selmodel` and no Copas-like empirical-likelihood model. A web search found the arXiv paper, a related diagnostic-test paper (Ann Inst Stat Math 2022) and no R or other code for this method. Not an exhaustive search. So there is no R implementation to compare against, but `metasens::copas` covers the conditional-likelihood side of the same family.

## Limits
- rho sits on the boundary (-1 with tau = 0) for the real data; the likelihood is near-degenerate there (rho bound used is 1 - 1e-6).
- Conditional fit is direct search, not EM, and may land on a different plateau point than the paper.
- Speed: a fit takes about 0.3 s for 14 studies, intervals about 10 s.
- Draft for review; not wired into any app page.
