# mapriors: page MAPEngine vs RBesT gMAP (native R on pc2)

Reference: R 4.6.0, RBesT 1.12.2, rstan 2.39.1, StanHeaders 2.39.2, posterior 1.8.1, jsonlite 2.0.0.
RBesT ships precompiled Stan models, so no Stan compilation was needed (the "skip if Stan cannot compile" branch did not apply).

Files: `gmap_ref.R` (reference run), `gmap_ref.json`/`.log`, `compare.cjs` (loads page MAPEngine in node vm), `merge_compare.cjs`,
`compare_results.json`, `compare_summary.txt` (+ `_p1/_p2/_p3` parts, run in parallel).

## What ran
- The 85 configurations pre-registered in `mapriors/validate/PREREG.md` (4 RBesT examples, 45 binary grid, 30 continuous grid, 6 probes).
- gMAP: 4 chains, 2000 warmup, 20000 iterations, `set.seed(36000+i)`. 0 divergences, no Rhat > 1.01.
- Page output was not tuned; the PREREG tolerances were applied unchanged.
- Config 4 (`crohn`): the RBesT `crohn` data has no `y.se`; I used se = 88/sqrt(n) (RBesT vignette convention). Re-run after fixing.

## Results
- **B1** (page vs gMAP posterior summaries, |diff| <= 4 MCSE + 1e-6): **765/765 pass**, max |z| = 2.97.
  Largest relative differences are about 1% to 4% on predictive quantiles, i.e. Monte Carlo noise of the Stan reference.
- **A2** (deterministic functions given the same mixture): **2111/2610 pass**.
  - Pass to machine precision: robustify weights, summary mean/sd, moment ESS, postmix (max rel about 1e-13), 85/85 each.
  - **Fail at the pre-registered tolerance:**
    - Quantiles of the mixture (tolerance 1e-7): max rel difference about 3e-5 (most configs fail at that tolerance).
    - ELIR ESS (tolerance 1e-6): 44/85 pass for MAP, 49/85 for robust; **max rel difference 0.21** (e.g. P1_allzero: page 108.05 vs R 137.16; bin_k3_p0.2_s1.5 robust: 2.56 vs 2.11).
    - Morita ESS: 84/85 MAP pass; one config at 2.7e-4 against 1e-4.
- The ELIR gap is large (up to 21%). A third, 256-bit computation (`elir-third/`) agrees with the page on every row that differs, to 8.8e-11. So on these 85 configurations the page's ELIR is the accurate one.
  For 28 of the 77 differing rows most of RBesT's gap is prior mass beyond what double precision can represent (components at the 1 + 1e-8 floor), where whether ELIR should count it is a question of definition. The other 49 are RBesT integration error.

## Not done
No comparison of gMAP with other priors (e.g. HalfNormal tau variations) beyond the 85 configs; no coverage/simulation work.
