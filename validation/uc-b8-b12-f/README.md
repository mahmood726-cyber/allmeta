# Use-case R validation, lane uc-b8-b12-f (papers B8, B9, B11, B12, F)

Everything here was executed on 23 Dec 2026: R 4.6.0 (Windows), metafor 5.2.1, EValue 4.1.4, metaBLUE 1.0.0, esc 0.5.1, irr 0.85, robvis 0.3.1, gsDesign 4.0.0, xml2 1.5.2,
and `b9_ccaR_cca.R`, the 1.3 KB `cca` function from the GitHub package thdiakon/ccaR (repository confirmed to exist via the GitHub API on 23 Dec 2026, last push 3 Sep 2022; not on CRAN; sourced, not installed). It implements the Pieper corrected-covered-area formula.
Pages were driven in headless Chromium (Playwright) from this checkout (origin/main d9eead9c9, newer than the bf0b655 the drafts used); drivers are in `page_drivers/`.
Page values come from `*_page*.json/csv` (what the page produced in this run). Where a number is "as recorded in the use case" the script says so in its header.

Not installed or not run: ASySD (GitHub package; installing it was blocked by the permission classifier, so no ASySD comparison), PRISMA2020 (installed, not used), the WebR "Verify in R" buttons, GRADEpro, a RoB 2 / QUADAS-2 / ROBINS-I / CERQual algorithm reference (no R package implements them).

| Script | Output | What it checks |
|---|---|---|
| b8_m2m.R | b8_m2m_output.txt | median page C3, 2 arms, vs metaBLUE (Wan.std, Luo.mean), closed-form Wan mean, metafor conv.fivenum (skewness T, critical value, log-normal mean/SD/T): max abs diff 2.7e-15 |
| b8_esplus.R | b8_esplus_output.txt | converter "From study data" panel, all 38 measures, vs metafor escalc: max abs diff 3.1e-15 |
| b8_converter_exported_check.R | b8_converter_exported_output.txt | the page's own exported check script, run in R: MATCH 21/21 (conversion table, E-value widget on SMD, study-data panel) |
| b8_independent.R | b8_independent_output.txt | independent calls: escalc, esc, EValue evalues.MD / evalues.RR |
| evalue_scripts/*.R | b8_evalue_exported_output.txt | E-value page exported scripts, 8 cases (RR, OR rare/common, HR rare/common, protective, CI spanning 1, point only): MATCH on all |
| b8_revman.R | b8_revman_output.txt | revman-importer counts vs independent xml2 parse of the .rm5 |
| b9_umbrella.R | b9_umbrella_output.txt, b9_umbrella_all_cases.csv | umbrella-overlap page, 57 inputs (the 55 stored ccaR cases, the built-in example, the space-separated case) vs ccaR::cca |
| b9_dedup_benford.R | b9_dedup_benford_output.txt | dedup pairs vs file labels, independent R trigram-Jaccard rule, PRISMA arithmetic, Benford MAD / chi-squared |
| b11_robpool.R | b11_robpool_output.txt | living-rob-pool 16+4 snapshots and bias-factor table vs metafor; alpha-spending vs gsDesign |
| b11_crossdesign_exported.R | b11_crossdesign_output.txt | cross-design exported script run in R + alpha sweep + leave-one-out |
| b11_everything_livingmeta.R | b11_everything_livingmeta_output.txt | everything-model vs rma.mv ML; living-meta BCG vs metafor (REML, PI, Egger lm, Begg, trim-and-fill) |
| b12_instruments.R | b12_instruments_output.txt | prisma-screen kappa vs irr::kappa2; robvis rob_summary vs the traffic-light summary bar; grade-sof arithmetic |
| f_forest.R | f_forest_output.txt | SGLT2 chain: ma-studies values, forest-plot / validator quantities, REML and DL I2, pooled HR to GRADE |

Findings where page and R disagree (reported, not tuned):
1. living-rob-pool "alpha-spending boundaries" table: page 3.256 2.859 2.482 2.334 2.098 2.139, gsDesign (sfLDOF, one-sided 0.025, same information fractions) 3.547 3.048 2.581 2.378 2.076 2.100.
2. living-meta Begg p 0.9029 equals Kendall normal approximation without continuity correction; metafor ranktest() gives p 0.9524 (same tau 0.0256). Egger -2.1000 equals regtest(model = "lm"); metafor's default regtest() gives a different quantity (p 0.4222).
3. esc::esc_mean_sd Hedges g differs from metafor/page in the 6th decimal (esc uses an approximate J); the page matches metafor.
4. cross-design "Design-bias RE" estimate (-1.2974) is exactly the RCT-only DerSimonian-Laird pool (R: design_mu), identical to the power prior at alpha 0.
