# lnM: plan written before our simulation was run (26 Dec 2026)

Method: Nakagawa et al. 2026, Ecology Letters, doi 10.1111/ele.70428 (lnM, delta variance eq 5 and 6, SAFE bootstrap eq 7-13).

Known before writing this: the paper's text, the authors' R functions, their data files and their stored simulation summary had been read. Our own simulation had not been run.

## What is compared
Per study: plug-in lnM with delta variance (only when MSB > MSW); SAFE with the paper's rule (eq 12 when defined, eq 13 otherwise); SAFE using the mean of the valid draws always (what the authors' `safe_lnM_indep` and orchaRd 2.2.1 return); |Hedges g| with the usual large-sample variance.

Pooled: REML random effects with a t(k-1) interval on |g|, on folded-normal |d| (the paper's |d|), on lnM (both SAFE rules, and plug-in with undefined studies dropped), and the older route: pool signed g first, then take the magnitude (|mu|, or E|theta| from the fitted normal).

## Truth
lnM = ln(|theta| / sqrt 2), the population ratio of eq 20 and 22. It is minus infinity at theta = 0. The authors' simulation instead uses 0.5 ln(theta^2/2 - 1/n0), which depends on the sample size; both are reported when we compare with their stored results.
On the SMD scale |g| and signed pooling aim at E|theta_i|. lnM aims at sqrt 2 exp(E lnM_i), the geometric mean of |theta_i|. They coincide when all studies share one |theta|. Each is judged against its own target.

## Settings
A. One study. Independent n = (5,5), (10,10), (20,20), (50,50), (3,7), (12,28); paired n = 10, 20 with rho = 0.8. theta = 0, 0.2, 0.5, 0.8, 1, 1.4, 2, 3. 10,000 data sets per cell, 2,000 valid bootstrap draws each. Seed 1001.
B. Pooling, 20 studies with n per arm 10, 20 or 50 in rotation. Common |theta| = 0, 0.2, 0.5, 0.8, 1.4; and theta_i ~ N(0, 0.5^2), N(0.5, 0.5^2). Also 100 studies at theta = 0. 1,000 meta-analyses each. Seed 2002.
C. Egger-type regression of the estimate on 1/sqrt(n0/2), as the paper recommends, with NO publication bias. 40 studies, n per arm 5, 8, 10, 15, 20, 30, 50, 100 in rotation. theta = 0, 0.2, 0.5, 0.8, 1.4, 2; and theta_i ~ N(0, 0.5^2). 1,000 each. Seed 3003.

## Rules
1. lnM (paper's SAFE rule) is "better than |g| pooling" in a setting only if its absolute bias on the SMD scale is smaller by more than 2 joint Monte Carlo SEs AND its coverage is closer to 95% by more than 2 points.
2. Between the two SAFE rules, the one with lower root mean squared error in more of the A cells with theta > 0 is called more accurate. The page default stays the published rule unless it is clearly worse; either way both are offered and the result is stated.
3. The Egger-type test is called valid in a setting if it rejects in 3% to 8% of meta-analyses.
4. theta = 0 has no true lnM. There we report what a user would read off: the pooled SMD-equivalent and how often the interval excludes values below 0.1.
5. All settings are reported, including the ones where lnM is worse.
