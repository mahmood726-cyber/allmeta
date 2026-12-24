# allmeta (MAPriors) vs RBesT 1.12-2: bug bench, 24 Dec 2026

**Register.** 82 rows from reading the RBesT 1.12-2 source and NEWS (three lanes: A mixtures/ESS/postmix 37, B EM fitting/CI/helpers 27, C gMAP/OC/boundaries 18), plus the pre-existing independent mpmath/MPFR audit in `mapriors/validate/PREREG.md` (A4/A7: RBesT less accurate on 962 of 962 disagreeing quantile/Morita/ELIR rows; ELIR integral below double precision for components at the 1+1e-8 floor). Files: `LANE_{A,B,C}_register.csv`, `ALLMETA_VS_RBEST_rows.csv` (per-row status), pc2 log in `rbest-bench/results/`. GitHub issues of Novartis/RBesT were not readable from this session (API needs push access), so the register is source and NEWS based, not issue based.

**Reproduction (pc2, native R 4.6.0, RBesT 1.12.2 CRAN, private library).** All 82 repro rows ran in under 2 minutes. 34 rows show the claimed behaviour in the output, 43 ran but I did not judge the output against the claim, 5 repro scripts are themselves invalid (A19 A27 B27 C14 C17) and are not counted as reproduced. Headline reproduced faults: ELIR of Beta(10, 1+1e-8) = 1.000003 (exact 11.00000001), Beta(10, 1.01) = 3.533 (exact 11.01), Beta(1.2, 1.1) = 2.048 (exact 2.3); `qmix` off by 0.022 in probability at sd 1e-4 and returning ±1.34e154 at p = 0 or 1 for multi-component mixtures; `qmix(lower.tail = FALSE)` crash for continuous mixtures; `summary` sd = 0 at mean 1e8, sd 1; `postmix` NaN for length-1/constant/empty normal data; two-sided `oc2S` 0.0131 where enumeration gives 0.822 (C01); `oc2S(..., eps)` crash with lower.tail = FALSE (C04); knn empty-cluster centre 0; BinaryExactCI labels "0%"/"100%" at alpha 0.001; `inv_logit` clamped at 2.2e-16.

**allmeta (mapriors page) by row (82):** avoided on tested inputs 11, shared 2, copied on purpose for RBesT parity 11, not tested 6, not applicable 52 (no gamma/beta-binomial/mixdiff/decision-boundary/MCMC path on the page; its operating characteristics are its own simulation, not oc2S).
- Avoided: A01/A02 (ELIR exact: 11.00000001, 11.01, 2.3), A05 (quantile exact to 1e-15 of scale down to 1e-6), A07, A14/A15/A17 (validation), A20, A33, B04 (exact Newton M-step), B19. Pinned in draft #1847 (9 node tests).
- Shared, fixed in draft #1848 (fail first 1/4, then 4/4): A12 mixture sd cancellation, A22 postmix with a non-finite mean.
- Copied on purpose (the validated 85/85 parity depends on it, so kept with a visible note): B01 weights-only EM stopping rule, B02/B03 the -30 floor, B09 empty-cluster centre 0, B10 draw-order dependence (note added to the ESS panel in #1848), B23, B24, A25, A27, A35, B06.
- Not tested: A18, A19, B11, B12, B13, B26.

**Wording for papers (B6):** "On the tested inputs the page does not show these specific faults of RBesT's ELIR, quantile and postmix code"; never claim the page is free of the family. The page's own EM mixture fit still shares RBesT's draw-order sensitivity.

**Open decisions for Mahmood.** (1) Merge #1847 pins and #1848. (2) Whether to replace the copied EM details (B01/B02/B09) by corrected versions, which would break the 85/85 RBesT parity pins (recommended no). (3) Rows C01, C02, C04 are strong RBesT faults (two-sided oc2S wrong; no page analogue); nothing was sent to the maintainers and no issue text was drafted.

Limits: no MCMC/rstan check, no re-run of the 962-row audit, rows A18 etc. untested.
