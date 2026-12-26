# B7 use cases: R validation (gsdesign page, tsa page, HTA cost-effectiveness engine)

Run 23 Dec 2026. R 4.6.0 (ucrt), gsDesign 4.0.0, rpact 5.0.0, metafor 5.2.1, RTSA 0.2.2, heemod 1.1.1, smaa 0.3.4. Page values come from running the repo's own page code headlessly (gsdesign and tsa pages in Edge via Playwright, HTA engine through the repo's vm harness in node), full precision. Nothing was tuned: where page and R disagree the table says so.

Regenerate: `python gs_page_run.py` then `Rscript gs_compare.R`; `python tsa_page_run.py` then `Rscript tsa_check.R`; `Rscript rtsa_check.R`; `node hta_page_run.cjs` then `Rscript hta_heemod_check.R`; `Rscript smaa_check.R`. (`CH=msedge` is the Playwright channel used.) Captured outputs are the `*_output.txt` files. `exported_*.R` are the two scripts the pages export (copied verbatim from the draft), run for real, outputs `exported_*_output.txt`.

| claim | R package | page | R | agree? |
|---|---|---|---|---|
| Group-sequential default (4 looks, one-sided 0.025, power 0.9, OBF-type): efficacy bounds | gsDesign 4.0.0 `gsDesign()` | 4.332633646052, 2.963130841980, 2.359044391859, 2.014090357290 | 4.33263364605, 2.96313084198, 2.35904439186, 2.01409035729 | yes, max abs diff 2.0e-12 |
| same: information ratio vs fixed design | gsDesign | 1.018279584520 | 1.018279584520 | yes, 2e-16 |
| same: expected information H0, H1; P(efficacy given H1) per look; power | gsDesign | 101.54%, 77.73%; .003497 .254367 .427396 .214740; 0.9000 | 1.015433, 0.777298; same | yes (page's exported script: MATCH 24/24) |
| same design | rpact 5.0.0 `getDesignGroupSequential` (asOF) | as above | 4.33263364605, 2.96313160, 2.35904428, 2.01409014; inflation 1.01828002 | yes within 7.6e-7 on bounds, 4.3e-7 on inflation (rpact's own accuracy) |
| Pocock-type, 4 looks: bounds, inflation, expected info (no stored R existed) | gsDesign, rpact | 2.368328, 2.367524, 2.358168, 2.350036; 1.177587; 116.4%, 69.7% | same to 4.4e-16; rpact 3e-7 | yes |
| Two-sided symmetric, total alpha 0.05 | gsDesign test.type 2 (alpha 0.025) | same bounds as one-sided 0.025 | same | yes, 2e-12 (answers the unchecked "convention" note: page's total-two-sided input equals gsDesign's per-side 0.025) |
| Extra designs: uneven timing 0.3/0.6/1 power 0.8; HSD gamma -4, 5 looks; power-family rho 2, 3 looks; futility non-binding OBF; futility binding HSD gamma -2 | gsDesign (test.type 1, 4, 3) | see `gs_compare_output.txt` | | yes, bounds, futility bounds, inflation, EN, P(eff H1): max 2e-12; rpact within 1.7e-5 |
| TSA, 14 magnesium trials, DL, OR 0.75, alpha .05, power .8: RIS | closed form + metafor 5.2.1 (`rma` DL and FE) | 257.9109979938 | 257.9109979938 | yes, 1.7e-13 |
| same: D squared, tau squared | metafor | 63.2284%, 0.11304162 | same | yes, <3e-14 |
| same: current information, % of RIS | metafor | 72.25483, 28.0154% | same | yes |
| same: cumulative Z, pooled log OR, 95% CI | metafor DL | -3.90574, -0.757728, (-1.137969, -0.377488) | same | yes, <3e-16 |
| inputs equal metafor::dat.egger2001[1:14,] via escalc (zero cell 0.5) | metafor escalc | | | yes, 4e-15 |
| boundary at last look 3.7030 | gsDesign `gsProbability` (crossing probability of the page's 14 boundaries vs the Lan-DeMets total-two-sided OBF spend) and the page's exported base-R recursion | 3.702965181136 | cumulative P(cross) 1.065494e-04 vs spend 1.065472e-04 (max abs 2.2e-9 over 14 looks); exported script (R recursion) 3.7029652, diff 2.5e-10 | yes (gsProbability integration accuracy ~2e-5 relative) |
| crossed: yes; TSA-adjusted CI (-1.4761, -0.0393) | metafor + boundary | -1.476118, -0.039339 | exported script: diff 4.8e-11 | yes |
| other settings: FE; DL first 8 trials; alpha .01 power .9 delta .2 | metafor, gsProbability | `tsa_check_output.txt` | | pool/RIS yes to 1e-13; boundary probability error 9.5e-8, 9.8e-12, 1e-24 abs (relative error 7e-6, 9e-4, 4e-3 at spends of 1e-2, 1e-8, 1e-22; gsProbability tolerance) |
| TSA vs RTSA 0.2.2 (IV weights, DL, random_adj D2, per-side spending): z, pooled OR | RTSA | z -3.90574, OR 0.46873 | z_random -3.90574, OR 0.46873; FE z -4.34137 (page FE -4.341368) | yes |
| same: information fraction, boundary now, adjusted CI | RTSA | 0.2802, 3.703, OR 0.2284-0.9614 | 0.3459, 3.637, OR 0.2315-0.9492 | NO, not the same method: RTSA's RIS is a patient count (HARIS 12554 vs AIS 4342), its spending is per side; page's information is 1/SE squared with total two-sided spending. Not tuned; documented convention difference |
| HTA engine, markov_simple (3.5%, 10 cycles, trapezoidal), no discounting | heemod 1.1.1 method life-table | costs 6187.554819, QALYs 4.950043855, LY 6.187554819 | same | yes, 0 / 9e-16 |
| same, with 3.5% discounting | heemod 1.1.1 | costs 5395.176273, QALYs 4.316141018 | costs 5483.004724, QALYs 4.386403780 | NO: page is 1.6% lower. Cause isolated: page discounts each time point t (0..N) then applies trapezoid weights; heemod discounts the cycle average at the start-of-cycle factor. Hand R of the page convention gives 5395.176273 (agrees to 6 dp) |
| Well-Sick-Dead, 2 strategies, 20 cycles, no discounting: costs, QALYs, LY, ICER | heemod | ICER 4387.511909 | same | yes, <4e-12 |
| same, 3.5% discounting: ICER | heemod | 5056.06 | 5046.20 | NO (same discounting convention; incremental costs 5677.99 vs 5767.75, QALYs 1.12301 vs 1.14299) |
| Supplementary (benefit-risk page, not in B7 text): deterministic values; P(best) | smaa 0.3.4 | 0.657492154/0.553468414/0.326564491; P(best) 0.8778, 0.1222, 0 | same to 9 dp; 0.87618, 0.12380, 0.00002 (2e6 draws) | yes, within 0.5 of the page's own MC SE |

Page numbers for the smaa row are the values stored in `benefit-risk/tests/example-replay.R` (generated by the page), not re-run here.

Not validated: the page's Monte Carlo simulation panel (R and page RNGs differ); HTA models other than markov_simple and the one defined in `hta_page_run.cjs`; a heemod vignette model itself (heemod's own vignette needs life tables and per-strategy tables; the two-state and three-state models here are written to the same counting rules instead).
