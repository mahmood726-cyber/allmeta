# Rare-events GLMM

Binomial-normal GLMM (no continuity correction).

The collapsed optional tools panel runs an independent analysis on the existing
integer events/totals input format. It offers a study subset (comma-separated
one-based row numbers), log-OR standard error, a two-sided normal coefficient
test, selectable confidence levels, optional Student-t inference with k-1 degrees
of freedom and unchanged SE, and an intercept-only prediction interval with t(k-1)
(variance = tau² + SE², as the Cochrane Handbook; metafor's default predict() uses the normal
quantile, which makes the interval equal the CI whenever tau² = 0). The optional study table
uses +0.5 in all four cells only when a cell is zero; it does not change the GLMM
likelihood. Rows dropped by the likelihood remain labelled in this table.

Click **Run optional analysis** after changing its inputs. Results above the panel
are unaffected. UM.RS remains R-only. Events/non-events mapping is not exposed:
R accepts fractional and missing counts that the existing integer-only engine
cannot reproduce. The input format does not support commas inside study labels.

Offline feature tests: `node --test rare-events-glmm/tests/*.test.cjs`. Oracle
fixtures live in `tests/fixtures/parity-oracle.json`; regenerate with
`Rscript --vanilla rare-events-glmm/tests/parity-oracle.R <output.json>` using
metafor 5.2-1 and meta 8.5-0. The synthetic examples are software fixtures, not
clinical evidence. These tests cover the added formulas and selected fits, not
universal engine parity or browser/pixel certification.

Part of the [allmeta](https://github.com/mahmood726-cyber/allmeta) collection.

Live: https://mahmood726-cyber.github.io/allmeta/rare-events-glmm/

<!-- ALM-AUTO-README-BEGIN (regenerate with scripts/gen_app_readmes.py) -->

## When to use

- **Category:** Pairwise MA
- **Data shape:** pairwise effect sizes — one row per study with `{label, est, se}` (or CI).
- **Purpose:** Binomial-normal GLMM (no continuity correction).

## Method papers

- Stijnen T, Hamza TH, Ozdemir P. Random effects meta-analysis of event outcome in the framework of the generalized linear mixed model with applications in sparse data. Stat Med. 2010;29(29):3046-3067. doi:10.1002/sim.4040

## Cite as

Click **📑 Cite as** inside the app for ready-to-paste Vancouver + BibTeX citations covering both the allmeta release and the relevant method paper(s).

## Reproducibility

- Receipts and JSON exports include `producedBy` (app version, git SHA, build timestamp) — see `shared/build-info.js`.
- For apps with a parity-checked engine, `shared/specs/` contains the R-reference test vectors. Run `python -m pytest tests/` for the full suite.
- Click **📝 Verify in R** to open a Shinylive R session with the current data pre-loaded for independent re-computation (where supported).

<!-- ALM-AUTO-README-END -->
